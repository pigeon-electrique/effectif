const { SlashCommandBuilder, EmbedBuilder, ActionRowBuilder, RoleSelectMenuBuilder, ComponentType } = require('discord.js');
const { getGuildData, updateGuildData, initGuild, setEffectifPanel } = require('../utils/dataManager');

// Mappage rôleId -> préfixe à ajouter devant le pseudo/nickname (l'utilisateur éditera ces valeurs manuellement)
// Exemple: ROLE_PREFIXES['123456789012345678'] = '🎖️|'; // le résultat sera '🎖️| Pseudo'
const ROLE_PREFIXES = {
  '1340638429733453893': '👑 |',
  '1340638429733453892': '⚡ |',
  '1340638429733453891': '🏛️ |',
  '1340803342011600970': '🎖️ |',
  '1340638429733453890': '🥈 |',
  '1340638429733453889': '🧪 |',
  '1340638429733453888': '👾 |',
  '1340638429733453887': '🏹 |',
  '1340638429733453886': '🪖 |',
  '1340638429733453885': '🧐 |'
};

function escapeForRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const SEPARATOR = '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━';

const effectifCommand = {
  data: new SlashCommandBuilder()
    .setName('effectif')
    .setDescription('Gestion des effectifs')
    .addSubcommand(subcommand =>
      subcommand
        .setName('setup')
        .setDescription('Configurer les rôles à afficher dans l\'embed (ouvre un menu multi-sélection)')
    )
    .addSubcommand(subcommand =>
      subcommand
        .setName('show')
        .setDescription('Afficher les effectifs de la notsobad')
    ),

  async execute(interaction) {
    const subcommand = interaction.options.getSubcommand();
    // Defer seulement pour show (non-éphémère), pas pour setup
    if (subcommand === 'show') {
      await interaction.deferReply({ ephemeral: false });
    }

    try {
      const guildId = interaction.guild.id;
      await initGuild(guildId);

      switch (subcommand) {
        case 'setup':
          await handleSetup(interaction, guildId);
          break;
        case 'show':
          await handleShow(interaction, guildId);
          break;
      }
    } catch (error) {
      if (interaction.replied || interaction.deferred) {
        await interaction.editReply({
          content: '❌ Une erreur est survenue lors de l\'exécution de la commande.',
          ephemeral: true
        });
      } else {
        await interaction.reply({
          content: '❌ Une erreur est survenue lors de l\'exécution de la commande.',
          ephemeral: true
        });
      }
    }
  }
};

module.exports = effectifCommand;
module.exports.refreshEffectifPanel = refreshEffectifPanel;
module.exports.handleMemberUpdate = handleMemberUpdate;
module.exports.handleMemberAdd = handleMemberAdd;
module.exports.handleMemberRemove = handleMemberRemove;

/**
 * Gère la sous-commande /effectif setup
 */
async function handleSetup(interaction, guildId) {
  const guild = interaction.guild;

  // Créer un RoleSelectMenu pour permettre la sélection de plusieurs rôles
  const customId = `effectif_setup_roles_${Date.now()}`;
  const roleSelectMenu = new RoleSelectMenuBuilder()
    .setCustomId(customId)
    .setPlaceholder('Cliquez ici et sélectionnez les rôles à afficher')
    .setMinValues(1)
    .setMaxValues(25);

  const row = new ActionRowBuilder().addComponents(roleSelectMenu);

  // Répondre avec le menu (non-déferé, donc non-éphémère et visible en channel)
  const menuMessage = await interaction.reply({
    content: '📋 Veuillez sélectionner les rôles que vous souhaitez afficher dans l\'embed (vous pouvez en sélectionner plusieurs) :',
    components: [row],
    fetchReply: true
  });

  // Attendre la sélection (timeout 60s)
  try {
    const selection = await menuMessage.awaitMessageComponent({
      componentType: ComponentType.RoleSelect,
      time: 60000
    });

    const selectedRoleIds = selection.values || [];

    if (selectedRoleIds.length === 0) {
      await selection.update({ content: '❌ Aucun rôle sélectionné.', components: [] });
      return;
    }

    // Valider les rôles
    const validRoles = [];
    const invalidRoles = [];

    for (const roleId of selectedRoleIds) {
      const role = guild.roles.cache.get(roleId);
      if (role && role.name !== '@everyone') {
        validRoles.push(roleId);
      } else {
        invalidRoles.push(roleId);
      }
    }

    if (validRoles.length === 0) {
      await selection.update({
        content: '❌ Aucun rôle valide sélectionné.',
        components: []
      });
      return;
    }

    // Enregistrer la configuration
    await updateGuildData(guildId, data => {
      data.configuredRoles = validRoles;
      return data;
    });

    // Confirmer
    let responseMessage = `✅ Configuration mise à jour !\n\n**${validRoles.length}** rôle(s) configuré(s) :\n`;
    for (const roleId of validRoles) {
      responseMessage += `• <@&${roleId}>\n`;
    }
    if (invalidRoles.length > 0) {
      responseMessage += `\n⚠️ ${invalidRoles.length} rôle(s) invalide(s) ignoré(s).`;
    }

    await selection.update({
      content: responseMessage,
      components: []
    });

    // Mettre à jour le panneau
    await refreshEffectifPanel(guild, { updatedBy: interaction.user.username });
  } catch (err) {
    // Timeout ou erreur
    try {
      await menuMessage.edit({
        content: '⏳ Sélection expirée ou annulée.',
        components: []
      });
    } catch (_) {
      // ignore
    }
  }
}

/**
 * Gère la sous-commande /effectif show
 */
async function handleShow(interaction, guildId) {
  const guild = interaction.guild;
  const guildData = await getGuildData(guildId);

  if (!guildData || !guildData.configuredRoles || guildData.configuredRoles.length === 0) {
    await interaction.editReply({
      content: '❌ Aucun rôle configuré. Utilisez `/effectif setup` pour configurer les rôles à afficher.',
      ephemeral: true
    });
    return;
  }

  const { embed, allowedMentions, error } = await buildEffectifEmbed(guild, guildData, {
    updatedBy: interaction.user.username,
    includeMentions: true
  });

  if (error) {
    await interaction.editReply({ content: error, ephemeral: true });
    return;
  }

  await interaction.editReply({
    embeds: [embed],
    allowedMentions
  });

  const sentMessage = await interaction.fetchReply();
  await setEffectifPanel(guildId, {
    channelId: sentMessage.channelId,
    messageId: sentMessage.id,
    updatedAt: new Date().toISOString()
  });
}

async function refreshEffectifPanel(guild, options = {}) {
  const guildData = await getGuildData(guild.id);
  if (!guildData || !guildData.configuredRoles || guildData.configuredRoles.length === 0) {
    return;
  }

  if (!guildData.effectifPanel || !guildData.effectifPanel.channelId || !guildData.effectifPanel.messageId) {
    return;
  }

  try {
    const channel = guild.channels.cache.get(guildData.effectifPanel.channelId)
      || await guild.channels.fetch(guildData.effectifPanel.channelId).catch(() => null);
    if (!channel || !channel.isTextBased()) {
      return;
    }

    const panelMessage = await channel.messages.fetch(guildData.effectifPanel.messageId).catch(() => null);
    if (!panelMessage) {
      // message introuvable -> nettoyage
      await setEffectifPanel(guild.id, null);
      return;
    }
    const { embed, error } = await buildEffectifEmbed(guild, guildData, {
      updatedBy: options.updatedBy || 'Mise à jour auto',
      includeMentions: false
    });

    if (error || !embed) return;

    // Éditer le message avec un timeout pour éviter les boucles
    const editResult = await Promise.race([
      panelMessage.edit({ embeds: [embed], allowedMentions: { parse: [], repliedUser: false } }),
      new Promise((_, reject) => setTimeout(() => reject(new Error('Edit timeout')), 10000))
    ]).catch(() => null);

    // Si l'édition a réussi, mettre à jour la date de mise à jour en base pour garder le panel lié au même message
    if (editResult) {
      try {
        await setEffectifPanel(guild.id, {
          channelId: guildData.effectifPanel.channelId,
          messageId: guildData.effectifPanel.messageId,
          updatedAt: new Date().toISOString()
        });
      } catch (_) {
        // ignore persistence errors
      }
    }
  } catch (_) {
    // silent
  }
}

async function handleMemberUpdate(oldMember, newMember) {
  if (!newMember || !newMember.guild) return;

  try {
    if (oldMember.partial) oldMember = await oldMember.fetch().catch(() => oldMember);
  } catch (_) {}
  try {
    if (newMember.partial) newMember = await newMember.fetch().catch(() => newMember);
  } catch (_) {
    return;
  }

  const guild = newMember.guild;
  const guildData = await getGuildData(guild.id);
  if (!guildData || !guildData.configuredRoles || guildData.configuredRoles.length === 0) {
    return;
  }

  // Vérifier si l'un des rôles configurés a changé
  const relevantRoles = new Set(guildData.configuredRoles);
  const oldRelevant = new Set([...oldMember.roles.cache.keys()].filter(id => relevantRoles.has(id)));
  const newRelevant = new Set([...newMember.roles.cache.keys()].filter(id => relevantRoles.has(id)));

  // Comparer les anciens et nouveaux rôles
  const changed = oldRelevant.size !== newRelevant.size
    || [...oldRelevant].some(id => !newRelevant.has(id))
    || [...newRelevant].some(id => !oldRelevant.has(id));

  if (!changed) {
    return;
  }

  console.log(`✅ Changement de rôle détecté pour ${newMember.user.tag}. Anciens: ${Array.from(oldRelevant).join(',')} -> Nouveaux: ${Array.from(newRelevant).join(',')}`);
  
  // Gérer le préfixe de pseudo si configuré pour les rôles
  try {
    // Trouver le rôle configuré le plus haut avant et après pour cet utilisateur
    const configured = guildData.configuredRoles || [];
    // Récupérer les rôles valides avec position
    const configuredWithPos = configured
      .map(id => {
        const r = guild.roles.cache.get(id);
        if (!r) return null;
        return { id, position: r.position };
      })
      .filter(Boolean)
      .sort((a, b) => b.position - a.position);

    let oldTop = null;
    let newTop = null;
    for (const r of configuredWithPos) {
      if (!oldTop && oldMember.roles.cache.has(r.id)) oldTop = r.id;
      if (!newTop && newMember.roles.cache.has(r.id)) newTop = r.id;
      if (oldTop && newTop) break;
    }

    // Appliquer changement de préfixe si nécessaire
    if (oldTop !== newTop) {
      await applyRolePrefixToMember(newMember, oldTop, newTop, guildData);
    }
  } catch (_) {
    // silent
  }

  // Pas de délai — mise à jour immédiate de l'embed
  await refreshEffectifPanel(guild, { updatedBy: 'Mise à jour auto' });
}

async function applyRolePrefixToMember(member, oldRoleId, newRoleId, guildData) {
  if (!member || !member.guild) return;
  const userId = member.id;

  const oldPrefix = oldRoleId ? ROLE_PREFIXES[oldRoleId] : null;
  const newPrefix = newRoleId ? ROLE_PREFIXES[newRoleId] : null;

  // If neither old nor new prefix configured AND there's no appliedPrefix stored, nothing to do
  const stored = guildData?.members?.[userId];
  const storedApplied = stored && stored.appliedPrefix ? stored.appliedPrefix : null;
  if (!oldPrefix && !newPrefix && !storedApplied) return;

  // Construire le regex pour supprimer les préfixes connus, puis déterminer la "base" du pseudo
  // Générer variantes des préfixes pour couvrir les variantes de pipe ('|' vs '｜') et espaces
  const rawPrefixes = Object.values(ROLE_PREFIXES).filter(Boolean);
  const prefixSet = new Set();
  for (const p of rawPrefixes) {
    const t = p.trim();
    prefixSet.add(t);
    // variantes avec barres pleines/ASCII
    prefixSet.add(t.replace(/\|/g, '｜'));
    prefixSet.add(t.replace(/｜/g, '|'));
  }
  const prefixes = Array.from(prefixSet);
  let stripRegex = null;
  if (prefixes.length > 0) {
    const escaped = prefixes.map(p => escapeForRegex(p)).join('|');
    // supprimer un ou plusieurs préfixes consécutifs en début de chaîne (variantes incluses)
    stripRegex = new RegExp('^(?:(?:' + escaped + ')\\s*)+', 'u');
  }

  const currentNick = member.nickname || null;
  let strippedCurrent = null;

  // Prefer removing the exact applied prefix stored in data first (precise), then fall back to generic stripRegex
  if (currentNick) {
    if (storedApplied) {
      const base = storedApplied.trim();
      const vars = new Set([base, base.replace(/\|/g, '｜'), base.replace(/｜/g, '|')]);
      const escApplied = Array.from(vars).map(v => escapeForRegex(v)).join('|');
      const specificRegex = new RegExp('^(?:(?:' + escApplied + ')\\s*)+', 'u');
      strippedCurrent = currentNick.replace(specificRegex, '').trim();
    }
    if ((!strippedCurrent || strippedCurrent.length === 0) && stripRegex) {
      strippedCurrent = currentNick.replace(stripRegex, '').trim();
    }
    // Si on n'a toujours pas retiré de préfixe mais le nickname contient des pipes,
    // tenter une suppression générique de tout bloc du type "quelquechose | " répété
    if ((!strippedCurrent || strippedCurrent === currentNick) && /[\|｜]/.test(currentNick)) {
      try {
        const genericRegex = new RegExp('^(?:(?:\\S+)\\s*[｜|]\\s*)+', 'u');
        const altStripped = currentNick.replace(genericRegex, '').trim();
        if (altStripped && altStripped.length > 0 && altStripped !== currentNick) {
          strippedCurrent = altStripped;
        }
      } catch (_) {
        // ignore regex errors
      }
    }
    if (!strippedCurrent) strippedCurrent = currentNick.trim();
  }

  // Priorité : nickname actuel (sans préfixe), sinon pseudo stocké, sinon nom d'utilisateur Discord
  const basePseudo = (strippedCurrent && strippedCurrent.length > 0)
    ? strippedCurrent
    : (stored && stored.pseudo ? stored.pseudo : member.user.username);

  // If newPrefix is set, set nickname to `${newPrefix} ${basePseudo}` (ensuring length <= 32)
  // If newPrefix is null but oldPrefix existed, remove prefix and set to basePseudo
  let newNick = null;
  if (newPrefix) {
    // compute allowed length for pseudo
    const allowed = Math.max(1, 32 - (newPrefix.length + 1)); // +1 for space
    const truncated = basePseudo.length > allowed ? basePseudo.slice(0, allowed) : basePseudo;
    newNick = `${newPrefix} ${truncated}`;
  } else {
    // remove prefix: use stored pseudo or username (and truncate if needed)
    const allowed = 32;
    const truncated = basePseudo.length > allowed ? basePseudo.slice(0, allowed) : basePseudo;
    newNick = `${truncated}`;
  }

  // Before setting, check current nickname to avoid unnecessary API call
  const existingNick = member.nickname || null;
  if (existingNick === newNick) return; // already correct

  try {
    if (!member.manageable) return;
    // Attempt to set nickname and only persist appliedPrefix on success
    await member.setNickname(newNick);

    try {
      await updateGuildData(member.guild.id, data => {
        if (!data.members) data.members = {};
        if (!data.members[userId]) data.members[userId] = {};
        if (newPrefix) {
          data.members[userId].appliedPrefix = newPrefix;
        } else {
          if (data.members[userId].hasOwnProperty('appliedPrefix')) delete data.members[userId].appliedPrefix;
        }
        return data;
      });
    } catch (_) {
      // ignore persistence errors
    }
  } catch (_) {
    // ignore setNickname errors
  }
}

async function handleMemberAdd(member) {
  if (!member || !member.guild) return;
  await refreshEffectifPanel(member.guild, { updatedBy: 'Mise à jour auto' });
}

async function handleMemberRemove(member) {
  if (!member || !member.guild) return;
  await refreshEffectifPanel(member.guild, { updatedBy: 'Mise à jour auto' });
}

async function buildEffectifEmbed(guild, guildData, options = {}) {
  const includeMentions = options.includeMentions ?? false;
  const updatedBy = options.updatedBy || 'Mise à jour auto';

  // Utiliser le cache en priorité pour rapidité, puis fetch si nécessaire
  let allMembers = Array.from(guild.members.cache.values());

  // Si le cache est vide ou très petit, faire un fetch (mais sans force pour plus de vitesse)
  if (allMembers.length < 10) {
    try {
      allMembers = await guild.members.fetch().then(collection => Array.from(collection.values()));
    } catch (err) {
      // silent
    }
  }

  // Filtrer les bots
  allMembers = allMembers.filter(m => !m.user.bot);

  // Construire les rôles configurés avec leur position
  const configuredRolesWithPosition = guildData.configuredRoles
    .map(roleId => {
      const role = guild.roles.cache.get(roleId);
      if (!role || role.name === '@everyone') return null;
      return { id: roleId, role, position: role.position };
    })
    .filter(Boolean)
    .sort((a, b) => b.position - a.position); // Tri par position (haut à bas)

  if (configuredRolesWithPosition.length === 0) {
    return {
      embed: null,
      allowedMentions: { parse: [], repliedUser: false },
      error: '❌ Aucun rôle valide configuré.'
    };
  }

  // Pour chaque membre, trouver son rôle configuré le plus haut
  const membersByRole = {};
  for (const roleInfo of configuredRolesWithPosition) {
    membersByRole[roleInfo.id] = [];
  }

  const membersPlaced = new Set(); // Tracker des membres déjà placés

  for (const member of allMembers) {
    // Pour ce membre, trouver son rôle configuré le plus haut
    for (const roleInfo of configuredRolesWithPosition) {
      if (member.roles.cache.has(roleInfo.id) && !membersPlaced.has(member.id)) {
        // Ce membre a ce rôle ET n'a pas déjà été placé
        membersByRole[roleInfo.id].push(member);
        membersPlaced.add(member.id);
        break; // Passer au membre suivant
      }
    }
  }

  const mentionedUsers = new Set();
  const mentionedRoles = new Set();
  const uniqueMembers = new Set();
  const embed = new EmbedBuilder()
    .setTitle('📊 EFFECTIF DE LA NOTSOBAD')
    .setColor(0xFFD100)
    .setDescription('\u200B\n')
    .setThumbnail(guild.iconURL({ size: 256, dynamic: true }) || null);

  for (const roleInfo of configuredRolesWithPosition) {
    const roleId = roleInfo.id;
    const role = roleInfo.role;
    const members = membersByRole[roleId];
    const count = members.length;
    mentionedRoles.add(role.id);

    let value;
    if (count > 0) {
      const sortedMembers = members.sort((a, b) =>
        a.displayName.localeCompare(b.displayName, 'fr', { sensitivity: 'base' })
      );
      const bulletLines = sortedMembers.map(member => {
        mentionedUsers.add(member.id);
        uniqueMembers.add(member.id);
        return `• <@${member.id}>`;
      });
      value = `\u200B\n${bulletLines.join('\n')}\n\u200B`;
      if (value.length > 1024) {
        value = value.slice(0, 1010) + '\n…\n\u200B';
      }
    } else {
      value = `\n*Aucun membre*\n\u200B`;
    }

    embed.addFields({
      name: `__${role.name.toUpperCase()}__ · **${count}**`,
      value,
      inline: false
    });
  }

  const now = new Date();
  const formattedDate = formatDate(now);
  const totalLine = `**Total effectif : ${uniqueMembers.size}**`;
  const updateLine = `Dernière mise à jour • ${updatedBy} • ${formattedDate}`;

  embed.addFields({
    name: SEPARATOR,
    value: `${totalLine}\n${updateLine}`,
    inline: false
  });

  const allowedMentions = includeMentions
    ? {
        users: Array.from(mentionedUsers).slice(0, 100),
        roles: Array.from(mentionedRoles).slice(0, 100),
        repliedUser: false
      }
    : { parse: [], repliedUser: false };

  return { embed, allowedMentions };
}

function formatDate(date) {
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const year = date.getFullYear();
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${day}/${month}/${year} ${hours}:${minutes}`;
}
