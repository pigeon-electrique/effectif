const fs = require('fs').promises;
const path = require('path');

const dataPath = path.join(__dirname, '..', 'data.json');

/**
 * Charge les données depuis le fichier JSON
 */
async function loadData() {
  try {
    const data = await fs.readFile(dataPath, 'utf8');
    return JSON.parse(data);
  } catch (error) {
    if (error.code === 'ENOENT') {
      // Le fichier n'existe pas, retourner un objet vide
      await saveData({});
      return {};
    }
    // silent
    return {};
  }
}

/**
 * Sauvegarde les données dans le fichier JSON
 */
async function saveData(data) {
  try {
    await fs.writeFile(dataPath, JSON.stringify(data, null, 2), 'utf8');
  } catch (error) {
    // silent
  }
}

/**
 * Initialise une guilde dans les données si elle n'existe pas
 */
async function initGuild(guildId) {
  const data = await loadData();
  if (!data[guildId]) {
    data[guildId] = {
      pseudos: {},
      members: {},
      configuredRoles: [],
      effectifPanel: null
    };
    await saveData(data);
  }
  // Migration pour les anciennes guildes sans configuredRoles ou effectifPanel
  if (!data[guildId].configuredRoles) {
    data[guildId].configuredRoles = [];
  }
  if (!Object.prototype.hasOwnProperty.call(data[guildId], 'effectifPanel')) {
    data[guildId].effectifPanel = null;
    await saveData(data);
  }
  return data[guildId];
}

/**
 * Supprime les données d'une guilde
 */
async function deleteGuild(guildId) {
  const data = await loadData();
  if (data[guildId]) {
    delete data[guildId];
    await saveData(data);
  }
}

/**
 * Récupère les données d'une guilde
 */
async function getGuildData(guildId) {
  const data = await loadData();
  return data[guildId] || null;
}

/**
 * Met à jour les données d'une guilde
 */
async function updateGuildData(guildId, updateFn) {
  const data = await loadData();
  if (!data[guildId]) {
    data[guildId] = { pseudos: {}, members: {}, configuredRoles: [], effectifPanel: null };
  }
  if (!data[guildId].configuredRoles) {
    data[guildId].configuredRoles = [];
  }
  if (!Object.prototype.hasOwnProperty.call(data[guildId], 'effectifPanel')) {
    data[guildId].effectifPanel = null;
  }
  const updatedData = updateFn(data[guildId]);
  data[guildId] = updatedData;
  await saveData(data);
  return updatedData;
}

async function setEffectifPanel(guildId, panelInfo) {
  return updateGuildData(guildId, data => {
    data.effectifPanel = panelInfo;
    return data;
  });
}

module.exports = {
  loadData,
  saveData,
  initGuild,
  deleteGuild,
  getGuildData,
  updateGuildData,
  setEffectifPanel
};

