const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');
const { getGuildData, updateGuildData, initGuild } = require('../utils/dataManager');

// Helper to safely edit the deferred reply, falling back to followUp if edit fails
async function safeEditReply(interaction, options) {
  try {
    await interaction.editReply(options);
  } catch (err) {
    try {
      await interaction.followUp(options);
    } catch (_) {
      // ignore
    }
  }
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('pseudo')
    .setDescription('Gestion des pseudos')
    .addSubcommand(subcommand =>
      subcommand
        .setName('set')
        .setDescription('Définir votre pseudo (une seule fois)')
        .addStringOption(option =>
          option
            .setName('nom')
            .setDescription('Le pseudo que vous souhaitez définir')
            .setRequired(true)
        )
    )
    .addSubcommand(subcommand =>
      subcommand
        .setName('annonce')
        .setDescription('Annoncer les membres qui n\'ont pas défini leur pseudo')
    )
    .addSubcommand(subcommand =>
      subcommand
        .setName('list_all')
        .setDescription('Lister tous les membres avec leur pseudo')
    )
    .addSubcommand(subcommand =>
      subcommand
        .setName('list_by_role')
        .setDescription('Lister les membres d\'un rôle avec leur pseudo')
        .addRoleOption(option =>
          option
            .setName('role')
            .setDescription('Le rôle à vérifier')
            .setRequired(true)
        )
    )
    .addSubcommand(subcommand =>
      subcommand
        .setName('list_by_user')
        .setDescription('Vérifier le pseudo d\'un utilisateur')
        .addUserOption(option =>
          option
            .setName('utilisateur')
            .setDescription('L\'utilisateur à vérifier')
            .setRequired(true)
        )
    ),

  async execute(interaction) {
    const subcommand = interaction.options.getSubcommand();
      // /pseudo set and /pseudo annonce must not be ephemeral so their confirmations/annonces are visible
      const ephemeral = !(subcommand === 'set' || subcommand === 'annonce');
      await interaction.deferReply({ ephemeral });

    try {
      const guildId = interaction.guild.id;
      await initGuild(guildId);

      switch (subcommand) {
        case 'set':
          await handleSet(interaction, guildId);
          break;
        case 'annonce':
          await handleAnnonce(interaction, guildId);
          break;
        case 'list_all':
          await handleListAll(interaction, guildId);
          break;
        case 'list_by_role':
          await handleListByRole(interaction, guildId);
          break;
        case 'list_by_user':
          await handleListByUser(interaction, guildId);
          break;
      }
    } catch (error) {
      // silent
      await safeEditReply(interaction, {
        content: '❌ Une erreur est survenue lors de l\'exécution de la commande.',
        ephemeral: true
      });
    }
  }
};

/**
 * Gère la sous-commande /pseudo set
 */
async function handleSet(interaction, guildId) {
  const userId = interaction.user.id;
  const pseudo = interaction.options.getString('nom');
  const member = interaction.member;

  const guildData = await getGuildData(guildId);
  
  // Vérifier si l'utilisateur a déjà défini un pseudo
  if (guildData.members[userId]) {
    await safeEditReply(interaction, {
      content: `❌ Vous avez déjà défini votre pseudo : **${guildData.members[userId].pseudo}**\nVous ne pouvez pas le modifier.`,
      ephemeral: true
    });
    return;
  }

  // Enregistrer le pseudo
  await updateGuildData(guildId, (data) => {
    data.members[userId] = {
      pseudo: pseudo,
      setAt: new Date().toISOString(),
      username: member.user.username,
      displayName: member.displayName
    };
    return data;
  });

  // Essayer de mettre à jour le pseudo (nickname) sur le serveur
  try {
    if (member && member.manageable) {
      await member.setNickname(pseudo).catch(() => null);
    } else if (member) {
      await member.setNickname(pseudo).catch(() => null);
    }
  } catch (_) {}

  // Confirmer publiquement (non-éphémère) que l'utilisateur a défini son pseudo
  await safeEditReply(interaction, {
    content: `✅ <@${userId}> a défini son pseudo pour : **${pseudo}**`,
    ephemeral: false
  });
}

/**
 * Gère la sous-commande /pseudo annonce
 */
async function handleAnnonce(interaction, guildId) {
  const guild = interaction.guild;
  // Essayer de récupérer tous les membres; si ça échoue, on retombe sur le cache
  let fetchedAll = true;
  try {
    await guild.members.fetch();
  } catch (err) {
    fetchedAll = false;
    // silent
  }

  const allMembers = guild.members.cache;
  const humanMembers = allMembers.filter(member => !member.user.bot);

  const guildData = await getGuildData(guildId);

  // Trouver les membres qui n'ont pas défini leur pseudo
  const membersWithoutPseudo = [];
  humanMembers.forEach(member => {
    if (!guildData.members[member.id]) {
      membersWithoutPseudo.push(member);
    }
  });

  membersWithoutPseudo.sort((a, b) => a.displayName.localeCompare(b.displayName, 'fr', { sensitivity: 'base' }));

  if (membersWithoutPseudo.length === 0) {
    await safeEditReply(interaction, {
      content: '✅ Tous les membres ont défini leur pseudo !',
      ephemeral: false
    });
    return;
  }

  // Construire un message texte (PAS d'embed) contenant un titre, instructions, avertissement, puis toutes les mentions.
  // On doit chunker car Discord limite le contenu des messages (~2000 chars).
  const mentionStrings = membersWithoutPseudo.map(m => `<@${m.id}>`);
  const mentionIds = membersWithoutPseudo.map(m => m.id);

  const header =
    `📢 Annonce : Pseudo non défini\n\n` +
    `**${membersWithoutPseudo.length}** membre(s) n'ont pas encore défini leur pseudo.\n\n` +
    `📝 **Comment définir votre pseudo :**\n` +
    `Utilisez la commande '/pseudo set nom: Votre Pseudo In-Game'\n\n` +
    `⚠️ **Important :** Vous ne pourrez le faire qu'une seule fois !\n\n` +
    `⚠️ Je vais mentionner tous les membres ci-dessous :\n\n` +
    (fetchedAll ? '' : '⚠️ Remarque : je n\'ai pas pu récupérer tous les membres du serveur, la liste peut être incomplète.\n\n');

  const MAX_MESSAGE = 1990; // small safety margin below 2000

  // Build chunks of mentions (first chunk must account for header length)
  const chunks = [];
  const chunkIds = [];

  let firstCap = Math.max(100, MAX_MESSAGE - header.length);
  let cap = firstCap;
  let current = '';
  let currentIds = [];

  for (let i = 0; i < mentionStrings.length; i++) {
    const mention = mentionStrings[i];
    const id = mentionIds[i];
    const sep = current.length === 0 ? '' : ' ';
    if (current.length + sep.length + mention.length > cap) {
      // push current
      if (current.length > 0) {
        chunks.push(current);
        chunkIds.push(currentIds);
      }
      // start new chunk (subsequent chunks use full MAX_MESSAGE)
      current = mention;
      currentIds = [id];
      cap = MAX_MESSAGE;
    } else {
      current = current + sep + mention;
      currentIds.push(id);
    }
  }
  if (current.length > 0) {
    chunks.push(current);
    chunkIds.push(currentIds);
  }

  try {
    // Send first message as the interaction reply (header + first chunk)
    const firstContent = header + (chunks[0] || '');
    await safeEditReply(interaction, {
      content: firstContent,
      allowedMentions: {
        users: chunkIds[0] || [],
        roles: [],
        repliedUser: false
      }
    });

    // Send remaining chunks as followUp messages
    for (let i = 1; i < chunks.length; i++) {
      await interaction.followUp({
        content: chunks[i],
        allowedMentions: {
          users: chunkIds[i] || [],
          roles: [],
          repliedUser: false
        }
      });
    }
  } catch (err) {
    // silent
    // Fallback: envoyer un message court indiquant le nombre et proposer /pseudo annonce en plusieurs fois
    await safeEditReply(interaction, {
      content: `❌ Impossible d'envoyer la liste complète des mentions (${membersWithoutPseudo.length} membres). Essayez de relancer la commande ou d'utiliser des segments.`,
      ephemeral: false
    });
  }
}

/**
 * Gère la sous-commande /pseudo list_all
 */
async function handleListAll(interaction, guildId) {
  const guildData = await getGuildData(guildId);
  
  const membersList = Object.entries(guildData.members)
    .sort(([, a], [, b]) => a.displayName.localeCompare(b.displayName, 'fr', { sensitivity: 'base' }))
    .map(([userId, data]) => {
      return `<@${userId}> → **${data.pseudo}**`;
    });

  if (membersList.length === 0) {
    await safeEditReply(interaction, { content: '❌ Aucun pseudo n\'a été défini pour le moment.', ephemeral: true });
    return;
  }

  const embed = new EmbedBuilder()
    .setTitle('📋 Liste de tous les pseudos')
    .setColor(0x00FF00)
    .setDescription(membersList.join('\n'))
    .setTimestamp()
    .setFooter({ text: `Total : ${membersList.length} pseudo(s) défini(s)` });

  // Discord limite à 4096 caractères
  if (membersList.join('\n').length > 4096) {
    await safeEditReply(interaction, { content: `✅ **${membersList.length}** pseudo(s) ont été définis.\n\nListe trop longue pour l\'afficher.`, ephemeral: true });
  } else {
    await safeEditReply(interaction, { embeds: [embed] });
  }
}

/**
 * Gère la sous-commande /pseudo list_by_role
 */
async function handleListByRole(interaction, guildId) {
  const role = interaction.options.getRole('role');
  const guild = interaction.guild;
  // Utiliser le cache des membres du rôle pour éviter un fetch global
  const membersWithRoleCollection = role.members ? role.members.filter(m => !m.user.bot) : guild.members.cache.filter(member => member.roles.cache.has(role.id) && !member.user.bot);

  const guildData = await getGuildData(guildId);
  
  const membersWithRole = Array.from(membersWithRoleCollection.values()).sort((a, b) =>
    a.displayName.localeCompare(b.displayName, 'fr', { sensitivity: 'base' })
  );

  if (membersWithRole.length === 0) {
    await safeEditReply(interaction, { content: '❌ Ce rôle n\'a aucun membre.', ephemeral: true });
    return;
  }

  // Séparer les membres avec pseudo et sans pseudo
  const membersWithPseudo = [];
  const membersWithoutPseudo = [];

  membersWithRole.forEach(member => {
    const userData = guildData.members[member.id];
    if (userData) {
      membersWithPseudo.push(`<@${member.id}> → **${userData.pseudo}**`);
    } else {
      membersWithoutPseudo.push(`<@${member.id}>`);
    }
  });

  // Si personne n'a défini son pseudo
  if (membersWithPseudo.length === 0) {
    // Envoyer un message court et sûr (éviter une très longue liste de mentions qui ferait échouer l'API)
    const count = membersWithoutPseudo.length;
    await safeEditReply(interaction, {
      content: `⚠️ Personne n'a encore défini son pseudo pour le rôle **${role.name}**. (${count} membre(s)).\nVous pouvez utiliser \'/pseudo annonce\' pour notifier les membres.`,
      ephemeral: true
    });
    return;
  }

  // Construire la description avec seulement les membres qui ont un pseudo
  const membersList = membersWithPseudo;
  
  const embed = new EmbedBuilder()
    .setTitle(`📋 Pseudos du rôle ${role.name}`)
    .setColor(role.color || 0x0000FF)
    .setDescription(membersList.join('\n'))
    .setTimestamp();

  const memberIdsWithRole = membersWithRole.map(member => member.id).slice(0, 100);
  if (membersList.join('\n').length > 4096) {
    await safeEditReply(interaction, { content: `✅ Le rôle **${role.name}** a **${membersList.length}** membre(s) avec pseudo.\n\nListe trop longue pour l'afficher.`, ephemeral: true });
  } else {
    await safeEditReply(interaction, {
      embeds: [embed],
      allowedMentions: {
        users: memberIdsWithRole,
        roles: [role.id],
        repliedUser: false
      }
    });
  }
}

/**
 * Gère la sous-commande /pseudo list_by_user
 */
async function handleListByUser(interaction, guildId) {
  const user = interaction.options.getUser('utilisateur');
  const member = await interaction.guild.members.fetch(user.id).catch(() => null);
  
  if (!member) {
    await safeEditReply(interaction, { content: '❌ Cet utilisateur n\'est pas sur ce serveur.', ephemeral: true });
    return;
  }

  const guildData = await getGuildData(guildId);
  const userData = guildData.members[user.id];

  const embed = new EmbedBuilder()
    .setTitle(`👤 État du pseudo de ${member.displayName}`)
    .setThumbnail(user.displayAvatarURL())
    .setColor(userData ? 0x00FF00 : 0xFF0000)
    .setTimestamp();

  if (userData) {
    embed.setDescription(
      `✅ **Pseudo défini :** ${userData.pseudo}\n` +
      `📅 **Défini le :** <t:${Math.floor(new Date(userData.setAt).getTime() / 1000)}:f>`
    );
  } else {
    embed.setDescription(
      `❌ **Aucun pseudo défini**\n\n` +
      `Cet utilisateur doit utiliser la commande \`/pseudo set nom:VotrePseudo\` pour définir son pseudo.`
    );
  }

  await safeEditReply(interaction, { embeds: [embed] });
}

