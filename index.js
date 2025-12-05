const { Client, GatewayIntentBits, REST, Routes } = require('discord.js');
const { config } = require('dotenv');
const fs = require('fs');
const path = require('path');

// Charger les variables d'environnement
config();

// Créer le client Discord
const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers
  ]
});

// Charger toutes les commandes depuis le dossier commands
const commandsPath = path.join(__dirname, 'commands');
const commandFiles = fs.readdirSync(commandsPath).filter(file => file.endsWith('.js'));

const commands = [];
const commandModules = new Map();

for (const file of commandFiles) {
  const filePath = path.join(commandsPath, file);
  const command = require(filePath);
  commandModules.set(path.parse(file).name, command);

  if ('data' in command && 'execute' in command) {
    commands.push(command.data.toJSON());
  } else if ('name' in command && 'execute' in command) {
    commands.push({
      name: command.name,
      description: command.description
    });
  }
}

function parseGuildIds() {
  const envValue = process.env.GUILD_IDS || process.env.GUILD_ID || '';
  return envValue
    .split(',')
    .map(id => id.trim())
    .filter(Boolean);
}

async function registerCommandsForGuilds(guildIds) {
  if (guildIds.length === 0) {
    guildIds = client.guilds.cache.map(guild => guild.id);
  }

  const rest = new REST({ version: '10' }).setToken(process.env.DISCORD_TOKEN);

  for (const guildId of guildIds) {
    try {
      // Optionnel: si CLEAR_GLOBAL_COMMANDS=1 dans l'environnement, on vide les commandes globales
      if (process.env.CLEAR_GLOBAL_COMMANDS === '1') {
        try {
          await rest.put(Routes.applicationCommands(client.user.id), { body: [] });
        } catch (_) {}
      }

      // Log current number of commands (debug aide pour les doublons)
      try {
        await rest.put(
          Routes.applicationGuildCommands(client.user.id, guildId),
          { body: commands }
        );
      } catch (_) {}
    } catch (error) {
      // ignore
    }
  }
}

async function registerCommands() {
  const guildIds = parseGuildIds();
  await registerCommandsForGuilds(guildIds);
}

// Événement : Bot prêt
client.once('ready', async () => {
  // bot ready
  
  // Enregistrer les commandes
  await registerCommands();
});

// Gérer les interactions (commandes slash)
client.on('interactionCreate', async interaction => {
  if (!interaction.isChatInputCommand()) return;

  const commandName = interaction.commandName;
  const command = commandModules.get(commandName);

  if (!command) {
    await interaction.reply({
      content: '❌ Commande introuvable.',
      ephemeral: true
    });
    return;
  }

  try {
    await command.execute(interaction);
    } catch (_) {
    const errorMessage = {
      content: '❌ Une erreur est survenue lors de l\'exécution de cette commande.',
      ephemeral: true
    };

    if (interaction.replied || interaction.deferred) {
      await interaction.editReply(errorMessage);
    } else {
      await interaction.reply(errorMessage);
    }
  }
});

client.on('guildCreate', async guild => {
  await registerCommandsForGuilds([guild.id]);
});

const effectifModule = commandModules.get('effectif');

if (effectifModule) {
  client.on('guildMemberUpdate', async (oldMember, newMember) => {
      try {
        await effectifModule.handleMemberUpdate?.(oldMember, newMember);
      } catch (_) {}
  });

  client.on('guildMemberAdd', async member => {
    try {
      await effectifModule.handleMemberAdd?.(member);
    } catch (_) {}
  });

  client.on('guildMemberRemove', async member => {
    try {
      await effectifModule.handleMemberRemove?.(member);
    } catch (_) {}
  });
}

// Événement : Le bot quitte un serveur
client.on('guildDelete', async guild => {
  const { deleteGuild } = require('./utils/dataManager');
  await deleteGuild(guild.id);
});

// Gérer les erreurs
client.on('error', () => {});
client.on('warn', () => {});

// Gérer les erreurs non capturées
process.on('unhandledRejection', () => {});

// Se connecter au bot
client.login(process.env.DISCORD_TOKEN).catch(() => process.exit(1));
