import { wareAwaitingSetup } from "../rolls/modifiers.js";
import { normaliseDrugSystem } from "./drugs.js";
import { defaultArmorUsed, weaponDataRepairs } from "./weapon-functions.js";
import { TACNET_KEY, OLD_TACNET_KEY, MESH_INSERTS_MARKER, carriedItemPlacements, keepBodyDamage } from "./morp-functions.js";
import { setAsideBodyConditions, bringBackBodyConditions } from "./conditions.js";
import { isDrone } from "./drones.js";
import { sceneSightChanges } from "../canvas/senses.js";

// The migration notice from 2.7 on: one dialog, its fixed parts translated, each release bringing
// only its own English text - a title, an introduction, the bullets of what changed and footnote
// comments. **Words** in the text are set in bold; everything else is plain text.
export const MIGRATION_NOTICE_TEMPLATE = "systems/eclipsephase/templates/chat/migration-notice.html";
export const SUPPORT_LINKS = {
  github: "https://github.com/Artemystra/eclipsephase",
  kofi: "https://ko-fi.com/diemen",
  discord: "https://discordapp.com/users/186786554230996993"
};

export const MIGRATION_NOTES = {
  "2.7": {
    title: "First time is free...!",
    intro: "Remember that shiny new world clock from our last patch? Turns out it makes a fantastic dealer. We hooked it up to every drug in the system, so you can stop counting hours on a napkin and get back to making questionable life choices with your characters. Here's what's in the bag...:",
    bullets: [
      "Every drug's **Duration** is now functional and runs on the clock.",
      "Drugs come in **packs** of five doses by default, settable per drug.",
      "Dropping the same drug, ammo or grenade again adds to your existing stack.",
      "Only **ammunition packs** load into a sprayer, and they cannot be taken. You decide whether a pack is one when you drop it on a sheet.",
      "A drug's effects apply when you **take** it, not while you carry it.",
      "Every drug is now either a **drug** or a **toxin**. The book's chapters live on as folders in the compendium.",
      "Drugs now bring their **situational modifiers** into your rolls, call for **checks** when they take hold and can leave **stress** behind when they wear off. Drugs already on your sheets get these from the compendium.",
      "Drugs on your sheets that were missing their effects get them from the compendium. Your own effects stay untouched.",
      "Drugs now also work **over time**, can lend **traits** while they run, and meet your **defensive ware**: Toxin Filters, Medichines, Nanophages, Digestive Symbiotes and Immunizers. Ware already on your sheets learns this here.",
      "Ware now brings its **situational bonuses** into your rolls - Grip Pads when climbing, Enhanced Hearing when listening and many more. Ware already on your sheets gets them from the compendium."
    ],
    comments: []
  },
  "2.9": {
    title: "We always aimed for that...",
    intro: "Weapons are updated a great deal in this iteration, agent, so you better gear up! While just rolling damage has been around for a while, combat now works on actual targets - and because that wasn't enough, grenades finally landed on the map as well, and your sleights do what their descriptions have been promising all along. So buckle up champ 'cause here. we. go!",
    bullets: [
      "Using Weapons and damaging Psi abilities is now a **target practice**! Choose your way to do harm, select your targets and cave in their faces... or melt them... or whatever...",
      "Weapons now have a **damage type** rather than just an ammo type, so armor knows whether it applies. The book's weapons get theirs here. For homebrew weapons we anticipate that energy weapons do energy damage and everything else is kinetic, so you might want to check on these items!",
      "There's a new kind of armor: based on the glow-up of Psi with 2.5 we now have the optional **mental armor**. Psi Armor sleights on your sheets learn about it here. You're now far better off against TITAN mutants - asyncs, sorry. I meant to say asyncs...",
      "Weapon **ranges** become numbers in metres, so the system can measure them for you. Ranges it cannot read stay as they are, and the GM gets a list of them in the chat.",
      "Grenades and cones are on the canvas at last: we're Firewall, who would leave a lasting imprint if not us? Ammunition and grenades get a structured **area**, and their **payloads** a form: only substances in that form can be loaded.",
      "Items named like a compendium entry pick up what they are missing from it. Your own values stay untouched.",
      "Breathers and sealed suits learn to keep **gas and contact substances** out.",
      "Psi sleights on your sheets get their **effects and target rules** from the compendium, unless they already have effects of their own.",
      "The token HUD carries the rulebook's **conditions**, and they do what they say: Incapacitated, Unconscious, Dazed and Immobilized stop the actions they rule out, the others put their modifiers on your rolls.",
      "Your side car shows what every **physical and mental** action costs you right now - one click shows where it comes from.",
      "Blinded fighters **perceive** before they strike, a target on the floor is easier to hit up close, and whoever cannot defend simply gets hit.",
      "Weapons with **Shock, Stun, Knockdown, Blinding, Pain and Entangling** ask their targets for the check, and a wound can knock you **prone** - or out cold.",
      "**Pain Tolerance** and **Anti-Glare** on your sheets learn here what they protect you from.",
      "Sleights that stun, blind, impair or freeze put their **conditions** on the target - Basilisk Stare, Short Circuit, Pain, Spam, Block Sense and their kin. The ones on your sheets learn it here.",
      "Beside all that, every item sheet got a new look, and there's a full range of melee updates and GM quality of life hacks in the quiver, so to speak."
    ],
    comments: [
      "Using the Ki module? Update it to 1.1 together with the system. Ki sleights already on your sheets keep their old data: drop them on the sheet again from the compendium to get the new effects."
    ]
  },
  "3.0": {
    title: "What we see in the shadows...",
    intro: "Feeling prepared, agent? No? Good, because you need to step up your game - and fast. TITAN is already waiting in the shadows. Don't see it? Then get your act together and your gear onto your body, switch to night vision and prepare your armor, or you will be taken by surprise, which will inevitably end in your own death. I have prepared a checklist for you, so you can keep track of all the things you need to keep track of:",
    bullets: [
      "What your character carries is now attached to your morph: whatever you had at hand before this update moves into your sleeved morph's peripherals - the rest into the Stash, which replaces the general inventory system. Only things you equipped can be used during your missions, so check your gear before the next firefight!",
      "Your vision has been updated as well. Tokens now see half a circle forward, clear up to 30 m and blurred beyond. If you bring a torchlight you might see in the dark, but to get a better understanding of your surroundings you might want to check out the different vision types you can now activate. New characters use this new system by default; old ones can be migrated with the secondary button down below.",
      "Infrared, Lidar, T-Ray, X-Ray, Radar, Sonar, Electrical Sense and Ego Sense are sights and senses of their own, each with its own pros and cons on the map. Ware, gear and sleights on your sheets get theirs from the compendium.",
      "A Portable Sensor is now one specific type of vision modifier: if you still carry an old one, you can now configure it in the chat.",
      "A TacNet shares what its members see and hear, so you don't need to give your team observer rights to share vision with them.",
      "To round everything up, you can now deploy vehicles and bots, and they receive a temporary sheet and a token of their own. Have a look at your options there and don't forget to equip them as well. Their token defaults to their chosen imagery.",
      "Each of these bodies now keeps its own damage, wounds and conditions, as well as its own token. So while you can still define one token for your character the traditional way, you can also make your token reflect the morph you are currently sleeved in. And since the damage is saved, the morph you left behind is exactly as broken as you remember it.",
      "Psi also got some of its missing pieces: influences the GM can choose, Checkout Time, Interference, fields, damage over time, psi-epsilon for your exsurgents, and sleights whose names stay hidden from your players to crank up the mystery factor.",
      "As always, this dialog helps your existing world keep up, so there's no need to create new characters: just migrate your old items and everything will work seamlessly.",
      "By popular demand we also corrected how pool points work after a roll, and added a little piece of code that shows you the reasoning behind the options we offer and why the rules support them."
    ],
    comments: [
      "If you're using the Shop or the Ki module: there's an update for those too, each harmonised to work with v3.0 of this system.",
      "Do you have issues with flashing lights, or are you using a slower machine? The vision settings have a calm Sight Display that shows every sight as a still picture."
    ]
  }
};

/**
 * A release text as markup: escaped, with **words** set in bold.
 * @param {String} text - The text
 * @returns {String} The markup
 */
export function noticeText(text) {
  return Handlebars.escapeExpression(String(text ?? "")).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>");
}

/**
 * Asks whether to migrate to a release, showing what the release brings. Several releases a world
 * takes at once share one notice: the first one's title and introduction, and everything they bring.
 * @param {String|String[]} versions - The release, or releases, keys of MIGRATION_NOTES
 * @param {Object} [options] - extra: a further note for this world only; vision: offer to switch
 *   sight on for existing characters as well
 * @returns {Promise<Object>} { start: true } to migrate, with vision: true to switch sight on as
 *   well; { cancelled: true } otherwise
 */
export async function migrationNotice(versions, { extra = "", vision = false } = {}) {
  const list = [versions].flat();
  const notes = list.map(version => MIGRATION_NOTES[version] ?? {});
  const content = await foundry.applications.handlebars.renderTemplate(MIGRATION_NOTICE_TEMPLATE, {
    version: list.at(-1),
    versions: list,
    title: notes[0].title ?? list[0],
    intro: noticeText(notes[0].intro),
    bullets: notes.flatMap(note => note.bullets ?? []).map(noticeText),
    comments: notes.flatMap(note => note.comments ?? []).map(noticeText),
    extra: extra ? noticeText(extra) : "",
    vision,
    links: SUPPORT_LINKS
  });
  const withSight = { action: "vision", label: game.i18n.localize("ep2e.migration.notice.vision"), callback: () => ({ start: true, vision: true }) };
  const result = await foundry.applications.api.DialogV2.wait({
    window: { title: game.i18n.localize("ep2e.migration.notice.windowTitle") },
    classes: ["ep2e-primary-right", "ep-migration-dialog"],
    content,
    buttons: [
      { action: "start", label: game.i18n.localize("ep2e.migration.notice.migrate"), default: true, callback: () => ({ start: true }) },
      ...(vision ? [withSight] : []),
      { action: "cancel", label: game.i18n.localize("ep2e.migration.notice.close"), callback: () => ({ cancelled: true }) }
    ],
    modal: true,
    rejectClose: false,
    position: { width: 700 }
  });
  return result ?? { cancelled: true };
}

export async function migrationLegacy(startMigration, endMigration){
    if (startMigration){
  
        for (let actor of game.actors){
      
          for(let item of actor.items) {
            let itemID = item._id;
            let itemType = item.type;
            let itemUpdated = item.system.updated
            let updateCost = "";
            let updateSlot = "";
            let updateMode = "";
            let updateWare = "";
            let updateSize = "";
            let updateVehicleType = "";
            let updateApt = "";
            let updatePsiType = "";
            let updateDuration = "";
            let updateAction = "";
            let updateProgram = "";
            let updateArmorUsed = "";
            let itemUpdate = [];
            let skillApt = item.system.aptitude;
            let psiType = item.system.psiType;
            let psiDuration = item.system.duration;
            let psiAction = item.system.actionType;
            let slotType = item.system.slotType;
            let costType = item.system.cost;
            let firingMode = item.system.firingMode;
            let armorUsed = item.system.armorused;
            let programLevel = item.system.programLevel;
            let vehicleType = item.system.type;
            let wareType = item.system.wareType;
      
            if (itemType === "gear" && !itemUpdated){
              switch (costType) {
                case 'Minor':
                  updateCost = "minor"
                  break;
                case 'Moderate':
                  updateCost = "moderate"
                  break;
                case 'Major':
                  updateCost = "major"
                  break;
                case 'Rare':
                  updateCost = "rare"
                  break;
                default:
                  break;
              }
      
              switch (slotType) {
                case 'Bulky':
                  updateSlot = "bulky"
                  break;
                case 'Consumable':
                  updateSlot = "consumable"
                  break;
                case 'Accessory':
                  updateSlot = "accessory"
                  break;
                case 'Not Mobile':
                  updateSlot = "notMobile"
                  break;
                default:
                  break;
              }
              itemUpdate.push({
                "_id" : itemID,
                "system.updated": true,
                "system.slotType": updateSlot,
                "system.cost": updateCost
              });
              actor.updateEmbeddedDocuments("Item", itemUpdate);
            }
      
            if (itemType === "rangedWeapon" && !itemUpdated){
              if (firingMode){
                switch (firingMode) {
                  case 'SS':
                    updateMode = "ss"
                    break;
                  case 'SA':
                    updateMode = "sa"
                    break;
                  case 'SA/BF':
                    updateMode = "saBF"
                    break;
                  case 'BF/FA':
                    updateMode = "bfFA"
                    break;
                  case 'SA/BF/FA':
                    updateMode = "saBFfa"
                    break;
                  default:
                    break;
                }
              }
      
              switch (costType) {
                case 'Minor':
                  updateCost = "minor"
                  break;
                case 'Moderate':
                  updateCost = "moderate"
                  break;
                case 'Major':
                  updateCost = "major"
                  break;
                case 'Rare':
                  updateCost = "rare"
                  break;
                default:
                  break;
              }
      
              switch (slotType) {
                case 'Integrated':
                  updateSlot = "integrated"
                  break;
                case 'Sidearm':
                  updateSlot = "sidearm"
                  break;
                case 'One Handed':
                  updateSlot = "oneHanded"
                  break;
                case 'Two Handed':
                  updateSlot = "twoHanded"
                  break;
                case 'Bulky':
                  updateSlot = "bulky"
                  break;
                default:
                  break;
              }
              itemUpdate.push({
                "_id" : itemID,
                "system.updated": true,
                "system.firingMode": updateMode,
                "system.slotType": updateSlot,
                "system.cost": updateCost
              });
              actor.updateEmbeddedDocuments("Item", itemUpdate);
            }
      
            if (itemType === "ccWeapon" && !itemUpdated){
              switch (costType) {
                case 'Minor':
                  updateCost = "minor"
                  break;
                case 'Moderate':
                  updateCost = "moderate"
                  break;
                case 'Major':
                  updateCost = "major"
                  break;
                case 'Rare':
                  updateCost = "rare"
                  break;
                default:
                  break;
              }
      
              switch (slotType) {
                case 'Integrated':
                  updateSlot = "integrated"
                  break;
                case 'Sidearm':
                  updateSlot = "sidearm"
                  break;
                case 'One Handed':
                  updateSlot = "oneHanded"
                  break;
                case 'Two Handed':
                  updateSlot = "twoHanded"
                  break;
                case 'Bulky':
                  updateSlot = "bulky"
                  break;
                default:
                  break;
              }
              itemUpdate.push({
                "_id" : itemID,
                "system.updated": true,
                "system.slotType": updateSlot,
                "system.cost": updateCost
              });
              actor.updateEmbeddedDocuments("Item", itemUpdate);
            }
      
            if (itemType === "armor" && !itemUpdated){
              switch (costType) {
                case 'Minor':
                  updateCost = "minor"
                  break;
                case 'Moderate':
                  updateCost = "moderate"
                  break;
                case 'Major':
                  updateCost = "major"
                  break;
                case 'Rare':
                  updateCost = "rare"
                  break;
                default:
                  break;
              }
      
              switch (slotType) {
                case 'Main Armor':
                  updateSlot = "main"
                  break;
                case 'Additional Armor':
                  updateSlot = "additional"
                  break;
                default:
                  break;
              }
              itemUpdate.push({
                "_id" : itemID,
                "system.updated": true,
                "system.slotType": updateSlot,
                "system.cost": updateCost
              });
              actor.updateEmbeddedDocuments("Item", itemUpdate);
            }
      
            if (itemType === "ware" && !itemUpdated){
              switch (costType) {
                case 'Minor':
                  updateCost = "minor"
                  break;
                case 'Moderate':
                  updateCost = "moderate"
                  break;
                case 'Major':
                  updateCost = "major"
                  break;
                case 'Rare':
                  updateCost = "rare"
                  break;
                default:
                  break;
              }
      
              switch (wareType) {
                case 'B':
                  updateWare = "b"
                  break;
                case 'BCH':
                  updateWare = "bch"
                  break;
                case 'BH':
                  updateWare = "bh"
                  break;
                case 'BHM':
                  updateWare = "bhm"
                  break;
                case 'BM':
                  updateWare = "bm"
                  break;
                case 'C':
                  updateWare = "c"
                  break;
                case 'CH':
                  updateWare = "ch"
                  break;
                case 'CHN':
                  updateWare = "chn"
                  break;
                case 'CHM':
                  updateWare = "chm"
                  break;
                case 'H':
                  updateWare = "h"
                  break;
                case 'HN':
                  updateWare = "hn"
                  break;
                case 'HMN':
                  updateWare = "hmn"
                  break;
                case 'N':
                  updateWare = "n"
                  break;
                case 'NH':
                  updateWare = "nh"
                  break;
                case 'MN':
                  updateWare = "mn"
                  break;
                default:
                  break;
              }
      
              itemUpdate.push({
                "_id" : itemID,
                "system.updated": true,
                "system.wareType": updateWare,
                "system.cost": updateCost
              });
              actor.updateEmbeddedDocuments("Item", itemUpdate);
            }
      
            if (itemType === "vehicle" && !itemUpdated){
              switch (costType) {
                case 'Minor':
                  updateCost = "minor"
                  break;
                case 'Moderate':
                  updateCost = "moderate"
                  break;
                case 'Major':
                  updateCost = "major"
                  break;
                case 'Rare':
                  updateCost = "rare"
                  break;
                default:
                  break;
              }
      
              switch (vehicleType) {
                case 'Robot':
                  updateVehicleType = "robot"
                  break;
                case 'Vehicle':
                  updateVehicleType = "vehicle"
                  break;
                case 'Morph':
                  updateVehicleType = "morph"
                  break;
                case 'Smart-Animal':
                  updateVehicleType = "animal"
                  break;
                default:
                  break;
              }
              
              switch (slotType) {
                case 'Very Small':
                  updateSize = "vs"
                  break;
                case 'Small':
                  updateSize = "s"
                  break;
                case 'Medium':
                  updateSize = "m"
                  break;
                case 'Large':
                  updateSize = "l"
                  break;
                case 'Very Large':
                  updateSize = "vl"
                  break;
                default:
                  break;
              }
      
              itemUpdate.push({
                "_id" : itemID,
                "system.updated": true,
                "system.type": updateVehicleType,
                "system.slotType": updateSize,
                "system.cost": updateCost
              });
              actor.updateEmbeddedDocuments("Item", itemUpdate);
            }
      
            if (itemType === "grenade" && !itemUpdated){
              switch (costType) {
                case 'Minor':
                  updateCost = "minor"
                  break;
                case 'Moderate':
                  updateCost = "moderate"
                  break;
                case 'Major':
                  updateCost = "major"
                  break;
                case 'Rare':
                  updateCost = "rare"
                  break;
                default:
                  break;
              }
              
              switch (slotType) {
                case 'Consumable':
                  updateSize = "consumable"
                  break;
                default:
                  break;
              }
      
              switch (armorUsed) {
                case 'None':
                  updateArmorUsed = "none"
                  break;
                case 'Kinetic':
                  updateArmorUsed = "kinetic"
                  break;
                case 'Energy':
                  updateArmorUsed = "energy"
                  break;
                default:
                  break;
              }
      
              itemUpdate.push({
                "_id" : itemID,
                "system.updated": true,
                "system.armorUsed": updateArmorUsed,
                "system.slotType": updateSize,
                "system.cost": updateCost
              });
              actor.updateEmbeddedDocuments("Item", itemUpdate);
            }
      
            if (itemType === "program" && !itemUpdated){
              switch (programLevel) {
                case 'Intruder':
                  updateProgram = "intruder"
                  break;
                case 'User':
                  updateProgram = "user"
                  break;
                case 'Admin':
                  updateProgram = "admin"
                  break;
                case 'Owner':
                  updateProgram = "owner"
                  break;
                default:
                  break;
              }
      
              itemUpdate.push({
                "_id" : itemID,
                "system.updated": true,
                "system.programLevel": updateProgram
              });
              actor.updateEmbeddedDocuments("Item", itemUpdate);
            }
            
            if (item.type === "knowSkill" && !itemUpdated || item.type === "specialSkill" && !itemUpdated){
              switch (skillApt) {
                case 'Intuition':
                  updateApt = "int"
                  break;
                case 'Cognition':
                  updateApt = "cog"
                  break;
                case 'Reflexes':
                  updateApt = "ref"
                  break;
                case 'Savvy':
                  updateApt = "sav"
                  break;
                case 'Somatics':
                  updateApt = "som"
                  break;
                case 'Willpower':
                  updateApt = "wil"
                  break;
                default:
                  break;
              }
                itemUpdate.push({
                  "_id" : itemID,
                  "system.updated": true,
                  "system.aptitude": updateApt
                });
                actor.updateEmbeddedDocuments("Item", itemUpdate);
              }
            
      
            if (item.type === "aspect" && !itemUpdated){
              switch (psiType) {
                case '':
                  updatePsiType = "gamma"
                  break;
                case 'none':
                  updatePsiType = "gamma"
                  break;
                case 'Gamma':
                  updatePsiType = "gamma"
                  break;
                case 'Chi':
                  updatePsiType = "chi"
                  break;
                case 'Epsilon':
                  updatePsiType = "epsilon"
                  break;
                default:
                  break;
              }
      
              switch (psiDuration) {
                case 'Instant':
                  updateDuration = "instant"
                  break;
                case 'Actions Turns':
                  updateDuration = "action"
                  break;
                case 'Minutes':
                  updateDuration = "minutes"
                  break;
                case 'Hours':
                  updateDuration = "hours"
                  break;
                case 'Sustained':
                  updateDuration = "sustained"
                  break;
                default:
                  break;
              }
      
              switch (psiAction) {
                case 'Quick':
                  updateAction = "quick"
                  break;
                case 'Task':
                  updateAction = "task"
                  break;
                case 'Complex':
                  updateAction = "complex"
                  break;
                default:
                  break;
              }
      
              itemUpdate.push({
                "_id" : itemID,
                "system.updated": true,
                "system.psiType": updatePsiType,
                "system.actionType": updateAction,
                "system.duration": updateDuration
              });
              actor.updateEmbeddedDocuments("Item", itemUpdate);
            }
          }
      
          if (actor.system.mods.woundMultiplier < 1){
            actor.update({"system.mods.woundMultiplier" : 1})
          }
      
          if (actor.type === "character"){
            let genderSelection = actor.system.ego.gender;
            let originSelection = actor.system.ego.origin;
            let sexSelection = actor.system.ego.sex;
            let updateGender = "";
            let updateOrigin = "";
            let updateSex = "";
            switch (originSelection) {
              case 'Anarchist':
                updateOrigin = "anarchist"
                break;
              case 'Argonaut':
                updateOrigin = "argonaut"
                break;
              case 'Barsoomian':
                updateOrigin = "barsoomian"
                break;
              case 'Brinker':
                updateOrigin = "brinker"
                break;
              case 'Criminal':
                updateOrigin = "criminal"
                break;
              case 'Extropian':
                updateOrigin = "extropian"
                break;
              case 'Hypercorps':
                updateOrigin = "hypercorps"
                break;
              case 'Jovian':
                updateOrigin = "jovian"
                break;
              case 'Lunar/Orbital':
                updateOrigin = "lunar"
                break;
              case 'Mercurial':
                updateOrigin = "mercurial"
                break;
              case 'Reclaimer':
                updateOrigin = "reclaimer"
                break;
              case 'Scum':
                updateOrigin = "scum"
                break;
              case 'Socialite':
                updateOrigin = "socialite"
                break;
              case 'Titanian':
                updateOrigin = "titanian"
                break;
              case 'Venusian':
                updateOrigin = "venusian"
                break;
              case 'Regional':
                updateOrigin = "regional"
                break;
              default:
                break;
            }
        
            switch (genderSelection) {
              case 'Cisgender':
                updateGender = "cis"
                break;
              case 'Transgender':
                updateGender = "trans"
                break;
              case 'Non-Binary':
                updateGender = "nonBi"
                break;
              case 'Genderfluid':
                updateGender = "fluid"
                break;
              case 'Agender':
                updateGender = "aGen"
                break;
              case 'Bigender':
                updateGender = "biGen"
                break;
              case 'Polygender':
                updateGender = "polGen"
                break;
              case 'Neutrois':
                updateGender = "neu"
                break;
              case 'Gender Apathetic':
                updateGender = "genAp"
                break;
              case 'Intergender':
                updateGender = "inter"
                break;
              case 'Demigender':
                updateGender = "demi"
                break;
              case 'Greygender':
                updateGender = "grey"
                break;
              case 'Aporgender':
                updateGender = "apora"
                break;
              case 'Maverique':
                updateGender = "mav"
                break;
              case 'Novigender':
                updateGender = "novi"
                break;
              default:
                break;
            }
        
            switch (sexSelection) {
              case 'Male':
                updateSex = "male"
                break;
              case 'Female':
                updateSex = "female"
                break;
              case 'Intersex':
                updateSex = "inter"
                break;
              case 'Dyadic':
                updateSex = "dyadic"
                break;
              default:
                break;
            }
      
            if (updateGender || updateOrigin || updateSex){
              actor.update({"system.ego.gender" : updateGender,"system.ego.origin" : updateOrigin,"system.ego.sex" : updateSex});
            }
          }
          
            
            actor.update({"system.aptitudes.cog.name" : "ep2e.actorSheet.aptitudes.cog", "system.aptitudes.int.name" : "ep2e.actorSheet.aptitudes.int","system.aptitudes.ref.name" : "ep2e.actorSheet.aptitudes.ref","system.aptitudes.sav.name" : "ep2e.actorSheet.aptitudes.sav","system.aptitudes.som.name" : "ep2e.actorSheet.aptitudes.som","system.aptitudes.wil.name" : "ep2e.actorSheet.aptitudes.wil", "system.aptitudes.cog.label" : "ep2e.actorSheet.aptitudes.cognition", "system.aptitudes.int.label" : "ep2e.actorSheet.aptitudes.intuition", "system.aptitudes.ref.label" : "ep2e.actorSheet.aptitudes.reflexes", "system.aptitudes.sav.label" : "ep2e.actorSheet.aptitudes.savvy", "system.aptitudes.som.label" : "ep2e.actorSheet.aptitudes.somatics", "system.aptitudes.wil.label" : "ep2e.actorSheet.aptitudes.willpower"});
          
        }
      
        game.settings.set("eclipsephase", "migrationVersion", "0.8.1");
        endMigration = true
        return {endMigration}
      }
}

export async function migrationPre0861(startMigration, endMigration){
    if (startMigration){
        for(let actor of game.actors){
            for(let item of actor.items){
                let itemID = item._id;
                let latestUpdate = "0.8.6.1";
                let itemUpdate = []

                itemUpdate.push({
                    "_id" : itemID,
                    "system.updated": latestUpdate
                  });
                  actor.updateEmbeddedDocuments("Item", itemUpdate);
            }
        }

        game.settings.set("eclipsephase", "migrationVersion", "0.8.6.1");
        endMigration = true
        return {endMigration}
    }
}

export async function migrationPre09(startMigration, endMigration){
  if (startMigration){
      for(let actor of game.actors){
          for(let item of actor.items){
            let latestUpdate = "0.9";
            let updated = foundry.utils.isNewerVersion(item.system.updated, "0.9")
            if(item.system.type === "animal" && !updated || item.system.type === "vehicle" && !updated || item.system.type === "robot" && !updated || item.system.type === "morph" && !updated){
              let itemID = item._id;
              let vig = item.system.vig;
              let mox = item.system.mox;
              let ins = item.system.ins;
              let flex = item.system.flex;
              let threat = item.system.threat;
              let cog = item.system.cog;
              let int = item.system.int;
              let ref = item.system.ref;
              let sav = item.system.sav;
              let som = item.system.som;
              let wil = item.system.wil;
              let curIns = item.system.curIns;
              let curMox = item.system.curMox;
              let curVig = item.system.curVig;
              let curFlex = item.system.curFlex;
              let curThreat = item.system.curThreat;
              let itemUpdate = [];
              let armorTotal = item.system.armor
              let movementType = item.system.mov
              let movementTypes = movementType.split(',');
              let number = 0;
              let animalUpdate = {"_id": itemID};
              let morphUpdate = {"_id": itemID};
              let generalUpdate = {"_id": itemID};
              let armor = {"_id": itemID};
              let movement = {"_id": itemID};
              
              if(item.system.type === "vehicle" || item.system.type === "robot"){
                generalUpdate["system.pools.vig.max"] = vig,
                generalUpdate["system.pools.vig.curent"] = curVig,
                generalUpdate["system.pools.flex.max"] = flex,
                generalUpdate["system.pools.flex.curent"] = curFlex
                generalUpdate["system.skills.1.name"] = game.i18n.localize("ep2e.skills.vigorSkills.fray");
                generalUpdate["system.skills.1.value"] = 30;
                generalUpdate["system.skills.2.name"] = game.i18n.localize("ep2e.skills.vigorSkills.guns");
                generalUpdate["system.skills.2.value"] = 30;
                generalUpdate["system.skills.3.name"] = game.i18n.localize('ep2e.item.additionalSkill.table.defaultHardwareLabel')+game.i18n.localize('ep2e.item.vehicle.skillFieldDefault');;
                generalUpdate["system.skills.3.value"] = 20;
                generalUpdate["system.skills.3.specname"] = item.name;
                generalUpdate["system.skills.4.name"] = game.i18n.localize("ep2e.skills.insightSkills.infosec");
                generalUpdate["system.skills.4.value"] = 20;
                generalUpdate["system.skills.5.name"] = game.i18n.localize("ep2e.skills.insightSkills.interface");
                generalUpdate["system.skills.5.value"] = 30;
                generalUpdate["system.skills.6.name"] = game.i18n.localize("ep2e.skills.insightSkills.perceive");
                generalUpdate["system.skills.6.value"] = 40;
                generalUpdate["system.skills.7.name"] = game.i18n.localize('ep2e.item.additionalSkill.table.defaultPilotLabel')+game.i18n.localize('ep2e.item.vehicle.skillFieldDefault');
                generalUpdate["system.skills.7.value"] = 60;
                generalUpdate["system.skills.7.specname"] = item.name;
                generalUpdate["system.skills.8.name"] = game.i18n.localize("ep2e.skills.insightSkills.research");
                generalUpdate["system.skills.8.value"] = 20;
                generalUpdate["system.skills.9.name"] = game.i18n.localize('ep2e.item.additionalSkill.table.defaultKnowLabel')+item.name+" Specs";
                generalUpdate["system.skills.9.value"] = 80;
                generalUpdate["system.updated"] = latestUpdate
              }

              if(item.system.type === "morph"){
                morphUpdate["system.aptitudes.cog.value"] = cog,
                morphUpdate["system.aptitudes.int.value"] = int,
                morphUpdate["system.aptitudes.ref.value"] = ref,
                morphUpdate["system.aptitudes.sav.value"] = sav,
                morphUpdate["system.aptitudes.som.value"] = som,
                morphUpdate["system.aptitudes.wil.value"] = wil,
                morphUpdate["system.pools.vig.max"] = vig,
                morphUpdate["system.pools.vig.curent"] = curVig,
                morphUpdate["system.pools.mox.max"] = mox,
                morphUpdate["system.pools.mox.curent"] = curMox,
                morphUpdate["system.pools.ins.max"] = ins,
                morphUpdate["system.pools.ins.curent"] = curIns,
                morphUpdate["system.pools.flex.max"] = flex,
                morphUpdate["system.pools.flex.curent"] = curFlex
                morphUpdate["system.updated"] = latestUpdate
              }

              if(item.system.type === "animal"){
                animalUpdate["system.aptitudes.cog.value"] = cog,
                animalUpdate["system.aptitudes.int.value"] = int,
                animalUpdate["system.aptitudes.ref.value"] = ref,
                animalUpdate["system.aptitudes.sav.value"] = sav,
                animalUpdate["system.aptitudes.som.value"] = som,
                animalUpdate["system.aptitudes.wil.value"] = wil,
                animalUpdate["system.pools.threat.max"] = threat,
                animalUpdate["system.pools.threat.curent"] = curThreat
                animalUpdate["system.updated"] = latestUpdate
                
              }
              
              for (let type of movementTypes){
                let toSplit = movementTypes[number].trim();
                
                let movementSplit = toSplit.split(' ');
                let speedKey = "system.movement."+(number+1)+".speed";
                let typeKey = "system.movement."+(number+1)+".type";
                movement[speedKey] = movementSplit[0];
                movement[typeKey] = movementSplit[1].toLowerCase();
                number++
              }

              if(armorTotal === "-" || !armorTotal){
                armor["system.armor.energy"] = 0;
                armor["system.armor.kinetic"] = 0;
              }
              else{
                let armorSplit =  armorTotal.split('/');
                armor["system.armor.energy"] = armorSplit[0];
                armor["system.armor.kinetic"] = armorSplit[1];
              }

              itemUpdate.push(generalUpdate, morphUpdate, animalUpdate, movement, armor);
                actor.updateEmbeddedDocuments("Item", itemUpdate);
            }
          }
      }

      game.settings.set("eclipsephase", "migrationVersion", "0.9");
      endMigration = true
      return {endMigration}
  }
}

export async function migrationPre093(startMigration, endMigration){
  if (startMigration){
      let actorsInQuestion = [];
      for(let actor of game.actors){
        let actorPartial = {"_id": actor._id, "name": actor.name, "unidentifiedWeapons": []}
        let unidentifiedWeapons = actorPartial.unidentifiedWeapons
          for(let item of actor.items){
            const currentVersion = item.system.updated
            const latestUpdate = "0.9.3";
            let updated = foundry.utils.isNewerVersion(currentVersion, latestUpdate)
            if(item.type === "rangedWeapon" && updated === false){
              let itemID = item._id;
              let itemName = item.name;
              let weaponUpdate = {"_id": itemID};
              let itemUpdate = [];
              
              if(itemName === "Battle Laser" || item.name === "Hand Laser" || item.name === "Laser Pulser (Lethal)" || item.name === "Laser Pulser (Stun)" || item.name === "MW Agonizer (Pain)" || item.name === "MW Agonizer (Roast)" || item.name === "Particle Beam Bolter" || item.name === "Stunner"){
                weaponUpdate["system.ammoType"] = "beam";
                weaponUpdate["system.updated"] = latestUpdate
              }

              else if(itemName === "Holdout" || item.name === "Medium Pistol" || item.name === "Heavy Pistol" || item.name === "Machine Pistol" || item.name === "Submachine Gun" || item.name === "Assault Rifle" || item.name === "Battle Rifle" || item.name === "Machine Gun" || item.name === "Sniper Rifle" || item.name === "Polygun Pistol" || item.name === "Polygun Rifle" || item.name === "Pult Gun - Roast" || item.name === "Pult Gun - Stun" || item.name === "Pult Rifle - Roast" || item.name === "Pult Rifle - Stun" || itemName.includes("Pult")){
                weaponUpdate["system.ammoType"] = "kinetic";
                weaponUpdate["system.updated"] = latestUpdate
              }

              else if(itemName === "Disposable Launcher" || item.name === "Seeker Armband" || item.name === "Seeker Pistol" || item.name === "Seeker Rifle" || item.name === "Underbarrel Seeker"){
                weaponUpdate["system.ammoType"] = "seeker";
                weaponUpdate["system.updated"] = latestUpdate
              }

              else if(itemName === "Buzzer" || item.name === "Freezer" || item.name === "Plasma Rifle" || item.name === "Shard Pistol" || item.name === "Shredder" || item.name === "Sprayer" || item.name === "Torch" || item.name === "Vortex Ring Gun"){
                weaponUpdate["system.ammoType"] = "spray";
                weaponUpdate["system.updated"] = latestUpdate
              }

              else if(itemName.includes("Rail")){
                weaponUpdate["system.ammoType"] = "rail";
                weaponUpdate["system.updated"] = latestUpdate
              }
              else {
                weaponUpdate["name"] = item.name;
                unidentifiedWeapons.push(weaponUpdate)
              }

              itemUpdate.push(weaponUpdate);
              actor.updateEmbeddedDocuments("Item", itemUpdate);
            }
          }
          
          let listOfUnidentifiedWeapons = actorPartial.unidentifiedWeapons
          if (listOfUnidentifiedWeapons.length){
            actorsInQuestion.push(actorPartial)
          }
      }

      if(actorsInQuestion.length){
        let catalogueWeapons = await weaponCategorization(actorsInQuestion)

        if(catalogueWeapons.cancelled){
          return
        }
  
        let weaponUpdate = catalogueWeapons.weaponUpdateList
  
        for (let itemPackage of weaponUpdate){
          let updateID = itemPackage._id;
          for(let actor of game.actors){
            let Updater = []
            if (actor._id === updateID){
              Updater.push(itemPackage[0]);
              actor.updateEmbeddedDocuments("Item", Updater);
            }
          }
        } 
      }

      game.settings.set("eclipsephase", "migrationVersion", "0.9.3");
      endMigration = true
      return {endMigration}
  }

  async function weaponCategorization(actorsInQuestion) {
    const resetButton = game.i18n.localize("ep2e.actorSheet.button.confirm");
    const dialogType = "weaponCategorization";
    const title = game.i18n.localize("ep2e.actorSheet.dialogHeadline.confirmationNeeded");
    const template = "systems/eclipsephase/templates/chat/list-dialog.html";

    const content = await foundry.applications.handlebars.renderTemplate(template, {
      actorsInQuestion,
      dialogType
    });

    const result = await foundry.applications.api.DialogV2.wait({
      window: { title },
      content,
      buttons: [
        {
          action: "confirm",
          label: resetButton,
          default: true,
          callback: (event, button) => {
            return _proWeaponCategorization(button.form);
          }
        }
      ],
      modal: true,
      rejectClose: false,
      position: { width: 791 }
    });

    return result ?? { cancelled: true };
  }

  function _proWeaponCategorization(form) {
    let weaponUpdateList = [];

    for (let key of Object.entries(form)){
      let updatePackage = []
      updatePackage._id = key[1].title

      let weaponUpdateItem = {"_id": key[1].name};
      weaponUpdateItem["system.ammoType"] = key[1].value;
      weaponUpdateItem["system.updated"] = "0.9.3"

      updatePackage.push(weaponUpdateItem)
      weaponUpdateList.push(updatePackage)
    }
    return {
      weaponUpdateList
    }

}
}

export function migrationPre095(startMigration, endMigration){
  
  const latestUpdate = "0.9.5";

  if (startMigration){
    for(let actor of game.actors){
      for(let item of actor.items){
        const currentVersion = item.system.updated
        let updated = foundry.utils.isNewerVersion(currentVersion, latestUpdate)
        
        if(item.type === "rangedWeapon" && updated === false || item.type === "ccWeapon" && updated === false){
          let itemUpdate = []
          let itemID = item._id;
          let traitList = item.system.description
          let traits = traitList.split(',');
          let dv = item.system.dv;
          let firingMode = item.system.firingMode;
          let range = item.system.range;
          let number = 0;
          let weaponUpdate = {"_id": itemID};
          let itemName = item.name;
          let currentVersion = item.system.updated;

          let nameSplit = itemName.split(" ")
          let nameJoin = nameSplit.join("").toLowerCase()

          if (nameJoin.includes("mwagonizer(p") || nameJoin.includes("laserpulser(s") || nameJoin.includes("pultgun-st") || nameJoin.includes("pultrifle-st")){

            itemDeletion(actor, itemID);

          }

          else if ( currentVersion != "0.9.5" ){
          let d10 = 0;
          let d6 = 0;
          let bonus = 0;
          
          if(dv){         

            let dvSplit = dv.split('+');
        
            for (let object of dvSplit){
        
              let converted = Number(object)
        
              if(object.includes("d10")){
                let d10Split = object.split("d10")
                let d10Join = d10Split.join("")
                d10 = d10Join
              }
              else if(object.includes("d6")){
                let d6Split = object.split("d6")
                let d6Join = d6Split.join("")
                d6 = d6Join
              }  
              else if(converted != NaN ){
                bonus = object
              }
            }

          }
          
          for (let type of traits){

            if (item.system.slotType === "twoHanded"){
              weaponUpdate["system.mode1.traits.twoHanded.value"] = true;
            }

            let toSplit = traits[number].trim();
            
            let traitSplit = toSplit.split(' ');
            let traitCamelCase = "";
            let traitLength = null;

            if(traitSplit){
              traitLength = traitSplit.length
            }

            if(traitLength > 1){
              for(let word of traitSplit){
                traitCamelCase += word.toLowerCase()
              }
            }
            else if (traitLength === 1){
              traitCamelCase = traitSplit[0].toLowerCase()
            }
            
            switch (traitCamelCase){
              case 'armorpiercing':
                weaponUpdate["system.mode1.traits.armorPiercing.value"] = true;
                break;
              case 'armor-piercing':
                weaponUpdate["system.mode1.traits.armorPiercing.value"] = true;
                break;
              case 'concealable':
                weaponUpdate["system.mode1.traits.concealable.value"] = true;
                break;
              case 'entangling':
                weaponUpdate["system.mode1.traits.entangling.value"] = true;
                break;
              case 'fixed':
                weaponUpdate["system.mode1.traits.fixed.value"] = true;
                break;
              case 'knockdown':
                weaponUpdate["system.mode1.traits.knockdown.value"] = true;
                break;
              case 'long':
                weaponUpdate["system.mode1.traits.long.value"] = true;
                break;
              case 'noclose':
                weaponUpdate["system.mode1.traits.noClose.value"] = true;
                break;
              case 'nopointblank':
                weaponUpdate["system.mode1.traits.noPointBlank.value"] = true;
                break;
              case 'nosmartlink':
                weaponUpdate["system.mode1.traits.noSmartlink.value"] = true;
                break;
              case 'pain':
                weaponUpdate["system.mode1.traits.pain.value"] = true;
                break;
              case 'pain(biomorphsonly)':
                weaponUpdate["system.mode1.traits.pain.value"] = true;
                break;
              case 'shock':
                weaponUpdate["system.mode1.traits.shock.value"] = true;
                break;
              case 'single-use':
                weaponUpdate["system.mode1.traits.singleUse.value"] = true;
                break;
              case 'steady':
                weaponUpdate["system.mode1.traits.steady.value"] = true;
                break;
              case 'stun':
                weaponUpdate["system.mode1.traits.stun.value"] = true;
                break;
              case 'fragile':
                weaponUpdate["system.mode1.traits.fragile.value"] = true;
                break;
              case 'reach':
                weaponUpdate["system.mode1.traits.reach.value"] = true;
                break;
              case 'touch-only':
                weaponUpdate["system.mode1.traits.touchOnly.value"] = true;
                break;
              case 'silencer':
                weaponUpdate["system.accessories.silencer.value"] = true;
                break;
              default:
                break;
            }
            number++
          }
          
          if(item.type === "rangedWeapon"){
            weaponUpdate["system.mode1.range"] = range;
            weaponUpdate["system.mode1.d10"] = d10;
            weaponUpdate["system.mode1.d6"] = d6;
            weaponUpdate["system.mode1.bonus"] = bonus;
            weaponUpdate["system.mode1.firingMode"] = firingMode;
            weaponUpdate["system.updated"] = latestUpdate;
            if (item.system.mode1.traits.noSmartlink.value === false){
              weaponUpdate["system.accessories.smartlink.value"] = true;
            }
          }

          if(item.type === "ccWeapon"){
            weaponUpdate["system.mode1.d10"] = d10;
            weaponUpdate["system.mode1.d6"] = d6;
            weaponUpdate["system.mode1.bonus"] = bonus;
            weaponUpdate["system.updated"] = latestUpdate;
          }

          if(nameJoin.includes("(roast)")){

            weaponUpdate["name"] = "Microwave Agonizer";
            weaponUpdate["img"] = "systems/eclipsephase/resources/icons/267_skill%20magic%20fire%20wall.png";
            weaponUpdate["system.additionalMode"] = true;
            weaponUpdate["system.description"] = "Originally developed for crowd control, the agonizer is also useful for repelling animals. The agonizer fires millimeter-wave beams that create an unpleasant burning sensation in skin (even through armor). Agonizers have two settings. The first is an active denial setting that causes extreme burning pain in biomorph targets, inflicting a pain effect and forcing them to move away from the beam. The second “roast” setting has the same effect as the first, but also actually burns the target. Synthmorphs are unaffected by the pain, but damaged by the roast.";
            weaponUpdate["system.mode1.name"] = "Roast";
            weaponUpdate["system.mode2.name"] = "Pain";
            weaponUpdate["system.mode2.firingMode"] = "sa";
            weaponUpdate["system.mode2.range"] = "15m";
            weaponUpdate["system.mode2.bonus"] = 0;
            weaponUpdate["system.mode2.d6"] = 0;
            weaponUpdate["system.mode2.d10"] = 0;
            weaponUpdate["system.mode2.traits.pain.value"] = true;
      
          }

          if(nameJoin.includes("(lethal)")){

            weaponUpdate["name"] = "Laser Pulser";
            weaponUpdate["img"] = "systems/eclipsephase/resources/icons/95_effect%20Slash%20damage.png";
            weaponUpdate["system.additionalMode"] = true;
            weaponUpdate["system.description"] = "The pulser emits focused beams of light that burn into the target and cause its outer surface to vaporize and expand, creating an explosive effect. The beam is pulsed in order to bite into the target before it is diffused. When fired in stun mode, it shoots a pulse at the target to create a ball of plasma, quickly followed by a second pulse that strikes the plasma and creates a flash-bang shockwave to stun and disorient the target and anyone next to them. Pulsers are vulnerable to atmospheric effects like dust, mist, smoke, or rain, however — the GM should reduce their effective range as appropriate. Laser pulses are invisible, but they can be seen with enhanced vision in atmosphere (or in the visual spectrum in smoky/polluted air) or in the shooter’s entoptics.";
            weaponUpdate["system.mode1.name"] = "Lethal";
            weaponUpdate["system.mode2.name"] = "Stun";
            weaponUpdate["system.mode2.firingMode"] = "ss";
            weaponUpdate["system.mode2.range"] = "100m (AoE 1m)";
            weaponUpdate["system.mode2.bonus"] = 0;
            weaponUpdate["system.mode2.d6"] = 1;
            weaponUpdate["system.mode2.d10"] = 0;
            weaponUpdate["system.mode2.traits.long.value"] = true;
            weaponUpdate["system.mode2.traits.twoHanded.value"] = true;
            weaponUpdate["system.mode1.traits.long.value"] = true;
            weaponUpdate["system.mode1.traits.twoHanded.value"] = true;
            
          }

          if(nameJoin.includes("pultgun-r")){

            weaponUpdate["name"] = "Pult Gun";
            weaponUpdate["img"] = "systems/eclipsephase/resources/icons/277_skill%20magic%20chain%20lightning.png";
            weaponUpdate["system.additionalMode"] = true;
            weaponUpdate["system.description"] = "Once created out of necessity, the pult gun is one of todays's most advanced and secure weapons. It came to be that scientists of the now Jovian Republic faced the issue of devastating station break downs, due to the usage of common kinetic firearms. While the firearms themselves had multiple safety measures and where only given out to trained personel, the fact of the mostly pre-fall station architecture posed a deathly threat to anyone who missed their tagets in just the wrong angle. The pult gun was the answer to that. It shoots a small nanite-capsule, that shields it's load on it's way to the target. After a given time the capsule breaks and releases the nanintes, that now try to crawl their target and zap it. Though if the payload 'senses' that it's not within it's target's reach, it aborts the attack and brings itself back to the gun it originates from (if possible) to reload the magazine and build a new capsule for another try.";
            weaponUpdate["system.mode1.name"] = "Kill";
            weaponUpdate["system.mode2.name"] = "Zap";
            weaponUpdate["system.mode2.firingMode"] = "sa";
            weaponUpdate["system.mode2.range"] = "40m";
            weaponUpdate["system.mode2.bonus"] = 0;
            weaponUpdate["system.mode2.d6"] = 0;
            weaponUpdate["system.mode2.d10"] = 1;
            weaponUpdate["system.mode2.traits.armorPiercing.value"] = true;
            weaponUpdate["system.mode2.traits.shock.value"] = true;
            
          }

          if(nameJoin.includes("pultrifle-r")){

            weaponUpdate["name"] = "Pult Rifle";
            weaponUpdate["img"] = "systems/eclipsephase/resources/icons/277_skill%20magic%20chain%20lightning.png";
            weaponUpdate["system.additionalMode"] = true;
            weaponUpdate["system.description"] = "Similar to the Pult Gun, the Pult Rifle's main purpose is safeguarding it's user from being a deadly threat for a whole station by just being fired. This safetymeasure though lacks the 'punch' when it comes to any combat situation in more than 0g, which is why the Pult Rifle can also shoot traditional kinetic ammunition. Due to it's unique structure it is not capable of shooting anything else than standard amunition, making it always second choice if you're bound to an on-planet-mission. Yet the fact that you 'cannot miss as long as you're in space' is still worth mentioning";
            weaponUpdate["system.mode1.name"] = "Seek";
            weaponUpdate["system.mode2.name"] = "Destroy";
            weaponUpdate["system.mode2.firingMode"] = "saBFfa";
            weaponUpdate["system.mode2.range"] = "100m";
            weaponUpdate["system.mode2.bonus"] = 2;
            weaponUpdate["system.mode2.d6"] = 0;
            weaponUpdate["system.mode2.d10"] = 2;
            weaponUpdate["system.mode2.traits.long.value"] = true;
            weaponUpdate["system.mode2.traits.twoHanded.value"] = true;
            weaponUpdate["system.mode1.traits.long.value"] = true;
            weaponUpdate["system.mode1.traits.twoHanded.value"] = true;
            
          }

          if(nameJoin.includes("vibroblade")){

            weaponUpdate["name"] = "Vibroblade";
            weaponUpdate["img"] = "systems/eclipsephase/resources/icons/321_weapon%20swords.png";
            weaponUpdate["system.additionalMode"] = true;
            weaponUpdate["system.description"] = "These buzzing electronic blades vibrate at a high frequency for extra cutting ability. This has little extra effect when stabbing or slashing, but can pierce armor when carefully sawing through something.";
            weaponUpdate["system.mode1.name"] = "Slicing";
            weaponUpdate["system.mode2.name"] = "Sawing";
            weaponUpdate["system.mode2.bonus"] = 0;
            weaponUpdate["system.mode2.d6"] = 1;
            weaponUpdate["system.mode2.d10"] = 3;
            weaponUpdate["system.mode2.traits.armorPiercing.value"] = true;
            weaponUpdate["system.mode1.traits.armorPiercing.value"] = true;
            
          }

          itemUpdate.push(weaponUpdate);
            actor.updateEmbeddedDocuments("Item", itemUpdate);
          }
        }
      }
    }

    game.settings.set("eclipsephase", "migrationVersion", "0.9.5");
    endMigration = true
    return {endMigration}
  }
}

export function migrationPre098(startMigration, endMigration){

  const latestUpdate = "0.9.8";

  if (startMigration){        
    for (let actor of game.actors){
      for (let item of actor.items){
          const currentVersion = item.system.updated
          let updated = foundry.utils.isNewerVersion(currentVersion, latestUpdate)
          if (item.type === "rangedWeapon" && updated === false){
              let weaponUpdate = []
              let name = item.system.ammoType
              let capitalizedName = name.charAt(0).toUpperCase() + name.slice(1);
              weaponUpdate.push({
                  "_id": item._id,
                  "system.updated": latestUpdate,
                  "system.ammoSelected._id": "-",
                  "system.ammoSelected.name": capitalizedName + " (Standard)",
                  "system.ammoSelected.dvModifier": {
                    "d10": null,
                    "d6": null,
                    "bonus": null,
                    "calculated": "ep2e.item.weapon.table.noDamageValueModifier"
                  },
                  "system.ammoSelected.description": "ep2e.item.weapon.table.ammoUsed.standardDescription",
                  "system.ammoSelected.traits": { 
                    "armorPiercing": {
                      "name": "ep2e.item.weapon.table.trait.armorPiercing",
                      "value": false
                    },
                    "blinding": {
                      "name": "ep2e.item.weapon.table.trait.blinding",
                      "value": false
                    },
                    "bioMorphsOnly": {
                      "name": "ep2e.item.weapon.table.trait.bioMorphsOnly",
                      "value": false
                    },
                    "disablesRadio": {
                      "name": "ep2e.item.weapon.table.trait.disablesRadio",
                      "value": false
                    },
                    "dvHalved": {
                      "name": "ep2e.item.weapon.table.trait.dvHalved",
                      "value": false
                    },
                    "dvOnMiss": {
                      "name": "ep2e.item.weapon.table.trait.dvOnMiss",
                      "value": false,
                      "dv": {
                        "d10": null,
                        "d6": null,
                        "bonus": null
                      }
                    },
                    "indirectOrBonus": {
                      "name": "ep2e.item.weapon.table.trait.indirectOrBonus",
                      "value": false,
                      "skillMod": null
                    },
                    "knockdown": {
                      "name": "ep2e.item.weapon.table.trait.knockdown",
                      "value": false,
                      "radius": null
                    },
                    "noDamage": {
                      "name": "ep2e.item.weapon.table.trait.noDamage",
                      "value": false
                    },
                    "pain": {
                      "name": "ep2e.item.weapon.table.trait.pain",
                      "value": false
                    },
                    "steady": {
                      "name": "ep2e.item.weapon.table.trait.steady",
                      "value": false
                    },
                    "stunBiomorphs": {
                      "name": "ep2e.item.weapon.table.trait.stunBiomorphs",
                      "value": false
                    },
                    "shock": {
                      "name": "ep2e.item.weapon.table.trait.shock",
                      "value": false
                    }
                  }
              })
              actor.updateEmbeddedDocuments("Item", weaponUpdate)
          }
      }
    }
    game.settings.set("eclipsephase", "migrationVersion", "0.9.8");
    endMigration = true
    return {endMigration}
  }
}

export function migrationPre0985(startMigration, endMigration){

  const latestUpdate = "0.9.8.5";

  if (startMigration){        
    for(let actors of game.actors){
      actors.update({"system.mods.iniMod" : 0});
    }
    game.settings.set("eclipsephase", "migrationVersion", latestUpdate);
    endMigration = true
    return {endMigration}
  }
}

//Morph Movement Migration into the new integer system
export function migrationPre0992(startMigration, endMigration){

  const latestUpdate = "0.9.9.2";
  if (startMigration){        
    for(let actor of game.actors){
      let update = {}
      if(actor.type === "character"){
        let morphs = "actor.system.bodies"
        for(let morphNumber = 1; morphNumber <= 6; morphNumber++){
          let morphPath = morphs + ".morph" + morphNumber;
          for (let movNumber = 1; movNumber <= 3; movNumber++){
            let morphMovement;
            let movType;
            if(movNumber === 1){
              morphMovement = eval(morphPath + ".movement");
              movType = eval(morphPath + ".movetype");
            }
            else {
              morphMovement = eval(morphPath + ".movement" + movNumber);
              movType = eval(morphPath + ".movetype" + movNumber);
            }
            if(morphMovement){
              let movSpeed = morphMovement;
              let movSplit = movSpeed.split('/');

              let updatePath = "system.bodies.morph" + morphNumber + ".movement" + movNumber
              update[updatePath + ".base"] = movSplit[0];
              update[updatePath + ".full"] = movSplit[1];
              update[updatePath + ".type"] = movType;

            }
            else{
              break;
            }
          }
        }
      }
      else{
        let morphPath = "actor.system.bodies.morph1"
        for (let movNumber = 1; movNumber <= 3; movNumber++){
          let morphMovement;
          let movType;
          if(movNumber === 1){
            morphMovement = eval(morphPath + ".movement");
            movType = eval(morphPath + ".movetype");
          }
          else {
            morphMovement = eval(morphPath + ".movement" + movNumber);
            movType = eval(morphPath + ".movetype" + movNumber);
          }
          if(morphMovement){
            let movSpeed = morphMovement;
            let movSplit = movSpeed.split('/');

            let updatePath = "system.bodies.morph1.movement" + movNumber
          }
          else{
            break;
          }
        }

      }
      actor.update(update)
    }
    game.settings.set("eclipsephase", "migrationVersion", latestUpdate);
    endMigration = true
    return {endMigration}
  }
}

//Morph Movement Migration into the new integer system
export function migrationPre110(startMigration, endMigration){

  const latestUpdate = "1.1.0";
  if (startMigration){        
    for(let actor of game.actors){
      
      let update = {}
      if(actor.type != "character"){
        
        update["system.mods.iniMod"] = parseInt(actor.system.mods.iniMod)
        update["system.threatlevel.current"] = parseInt(actor.system.threatLevel.current)
        update["system.threatlevel.armorTotal"] = parseInt(actor.system.threatLevel.total)

      }

      if(actor.type != "goon")
        update["system.psiStrain.infection"] = parseInt(actor.system.psiStrain.infection)

      update["system.updated"] = latestUpdate

      actor.update(update)
    }
    game.settings.set("eclipsephase", "migrationVersion", latestUpdate);
    endMigration = true
    return {endMigration}
  }
}

export async function migrationPre150(startMigration, endMigration) {
  const latestUpdate = "1.5";
  if (!startMigration) return { endMigration: false };

  const ACTOR_TYPES = new Set(["character", "npc", "goon"]);

  const DELETE_ITEM_TYPES = new Set(["morphTrait", "trait", "flaw", "morphFlaw"]);

  const actors = game.actors.filter(a => ACTOR_TYPES.has(a.type));
  const total = actors.length || 1;

  const uiBar = epCreateProgressDialog(`EP Migration ${latestUpdate}`);
  uiBar.set(0, "Preparing migration…", `0/${total}`);

  let doneCount = 0;

  const pack = game.packs.get("eclipsephase.morphs");
  if (!pack) {
    console.error(`[EP Migration ${latestUpdate}] Pack eclipsephase.morphs not found`);
    uiBar.fail("Migration cancelled: morph pack not found");
    return { endMigration: false };
  }

  const baseMorphDoc = await pack.getDocument("eNfxIGfFrEG2zqa9");
  if (!baseMorphDoc) {
    console.error(`[EP Migration ${latestUpdate}] Morph eNfxIGfFrEG2zqa9 not found in pack`);
    uiBar.fail("Migration cancelled: base morph not found");
    return { endMigration: false };
  }

  try {
    const worldDeleteIds = game.items
      .filter((i) => DELETE_ITEM_TYPES.has(i.type))
      .map((i) => i.id);

    if (worldDeleteIds.length) {
      await Item.deleteDocuments(worldDeleteIds);
      console.log(
        `[EP Migration ${latestUpdate}] World Items: deleted ${worldDeleteIds.length} deprecated items`
      );
    } else {
      console.log(`[EP Migration ${latestUpdate}] World Items: nothing to delete`);
    }
  } catch (err) {
    console.error(`[EP Migration ${latestUpdate}] World Items: deletion failed`, err);
  }

  for (let i = 0; i < actors.length; i++) {
    if (uiBar.state.cancelled) {
      uiBar.fail(`Migration cancelled (${doneCount}/${total})`);
      return { endMigration: false };
    }

    const actor = actors[i];

    uiBar.set(
      Math.floor((doneCount / total) * 100),
      `Processing: ${actor.name}`,
      `${doneCount + 1}/${total}`
    );

    await actor.update({ "flags.eclipsephase.migrating": true });

    try {
      try {
        const aeIds = actor.effects?.map((e) => e.id) ?? [];
        if (aeIds.length) {
          await actor.deleteEmbeddedDocuments("ActiveEffect", aeIds);
          console.log(
            `[EP Migration ${latestUpdate}] ${actor.name}: deleted ${aeIds.length} actor ActiveEffects`
          );
        }
      } catch (err) {
        console.error(
          `[EP Migration ${latestUpdate}] ${actor.name}: deleting ActiveEffects failed`,
          err
        );
      }

      const deleteIds = actor.items
        .filter((i) => DELETE_ITEM_TYPES.has(i.type))
        .map((i) => i.id);

      if (deleteIds.length) {
        await actor.deleteEmbeddedDocuments("Item", deleteIds);
        console.log(
          `[EP Migration ${latestUpdate}] ${actor.name}: deleted ${deleteIds.length} deprecated embedded items`
        );
      }

      const result = await _ep150_createMorphsFromLegacy(actor, baseMorphDoc);

      console.log(
        `[EP Migration ${latestUpdate}] ${actor.name}: created morphs=${(result?.createdIds ?? []).join(", ")}`
      );
    } catch (err) {
      console.error(`[EP Migration ${latestUpdate}] ${actor.name}: migration failed`, err);
    }

    await actor.update({ "flags.eclipsephase.migrating": false });

    doneCount++;
    uiBar.set(
      Math.floor((doneCount / total) * 100),
      `Processed: ${actor.name}`,
      `${doneCount}/${total}`
    );

    if (uiBar.state.cancelled) {
      uiBar.fail(`Migration cancelled (${doneCount}/${total})`);
      return { endMigration: false };
    }

    await new Promise(r => setTimeout(r, 0));
  }

  try {
    const worldUpdates = game.items
      .filter(i => i.type === "aspect" && _ep25_SLEIGHT_DAMAGE[i.name] && !i.system.damage?.d10)
      .map(i => ({ _id: i.id, "system.damage": _ep25_SLEIGHT_DAMAGE[i.name] }));
    if (worldUpdates.length) await Item.updateDocuments(worldUpdates);
  } catch (err) {
    console.error(`[EP Migration ${latestUpdate}] world items: psi sleight damage backfill failed`, err);
  }

  try {
    for (const item of game.items) await _ep25_addBrainWareMarker(item);
  } catch (err) {
    console.error(`[EP Migration ${latestUpdate}] world items: brain ware marker backfill failed`, err);
  }

  await game.settings.set("eclipsephase", "migrationVersion", latestUpdate);
  uiBar.done(`Migration finished (${doneCount}/${total})`);
  return { endMigration: true };
}

// Creates morph items from legacy actor.system.bodies data, falling back to baseMorphDoc for
// npc/goon with no morph. Returns { createdIds: string[], keyToItemId: Record<string,string> }.
async function _ep150_createMorphsFromLegacy(actor, baseMorphDoc) {
  const bodies = actor.system?.bodies ?? {};

  if (actor.type === "character") {
    const activeKey = bodies.activeMorph;
    const morphKeys = ["morph1", "morph2", "morph3", "morph4", "morph5", "morph6"];

    const docsToCreate = [];
    const keyToIndex = new Map();

    for (const key of morphKeys) {
      const legacy = bodies[key];
      const dur = Number(legacy?.dur ?? 0);

      if (!legacy || !dur) continue;

      const systemData = _ep150_mapLegacyMorphToItemSystem(legacy);

      keyToIndex.set(key, docsToCreate.length);
      docsToCreate.push({
        name: legacy.name || "Morph",
        type: "morph",
        img:
          legacy.img ||
          systemData.img ||
          "systems/eclipsephase/resources/img/anObjectificationByMichaelSilverRIP.jpg",
        system: systemData,
      });
    }

    if (!docsToCreate.length) {
      const [createdFallback] = await actor.createEmbeddedDocuments("Item", [
        baseMorphDoc.toObject(),
      ]);

      if (createdFallback) {
        await actor.update({ "system.activeMorph": createdFallback.id });
        return { createdIds: [createdFallback.id], keyToItemId: {} };
      }
      return { createdIds: [], keyToItemId: {} };
    }

    const created = await actor.createEmbeddedDocuments("Item", docsToCreate);
    const createdIds = created.map((d) => d.id);

    const keyToItemId = {};
    for (const [key, idx] of keyToIndex.entries()) {
      keyToItemId[key] = createdIds[idx];
    }

    let activeItemId = createdIds[0];
    if (activeKey && keyToItemId[activeKey]) {
      activeItemId = keyToItemId[activeKey];
    }
    await actor.update({ "system.activeMorph": activeItemId });

    await _ep150_rebindItemsToNewMorphIds(actor, keyToItemId);

    return { createdIds, keyToItemId };
  }

  if (actor.type === "npc" || actor.type === "goon") {
    const legacy = bodies.morph1;
    const dur = Number(legacy?.dur ?? 0);

    if (!legacy || !dur) {
      const [createdFallback] = await actor.createEmbeddedDocuments("Item", [
        baseMorphDoc.toObject(),
      ]);

      if (createdFallback) {
        await actor.update({ "system.activeMorph": createdFallback.id });
        return { createdIds: [createdFallback.id], keyToItemId: {} };
      }
      return { createdIds: [], keyToItemId: {} };
    }

    const systemData = _ep150_mapLegacyMorphToItemSystem(legacy);

    const [createdMorph] = await actor.createEmbeddedDocuments("Item", [
      {
        name: legacy.name || "Morph",
        type: "morph",
        img: legacy.img || "systems/eclipsephase/resources/img/anObjectificationByMichaelSilverRIP.jpg",
        system: systemData,
      },
    ]);

    if (createdMorph) {
      await actor.update({ "system.activeMorph": createdMorph.id });
      return { createdIds: [createdMorph.id], keyToItemId: {} };
    }
    return { createdIds: [], keyToItemId: {} };
  }

  return { createdIds: [], keyToItemId: {} };
}

// Rewrites items with system.boundTo === "morph1".."morph6" to the new morph item's id.
async function _ep150_rebindItemsToNewMorphIds(actor, keyToItemId) {
  if (!keyToItemId || !Object.keys(keyToItemId).length) return;

  const updates = [];

  for (const item of actor.items) {
    const boundTo = item.system?.boundTo;

    if (typeof boundTo === "string" && keyToItemId[boundTo]) {
      updates.push({
        _id: item.id,
        "system.boundTo": keyToItemId[boundTo],
      });
    }
  }

  if (!updates.length) return;

  await actor.updateEmbeddedDocuments("Item", updates);
  console.log(
    `[EP Migration 1.5] ${actor.name}: rebound ${updates.length} items from morphX -> new morph item ids`
  );
}

// Maps the old system.bodies.morphX shape to the new Item(type="morph").system model.
function _ep150_mapLegacyMorphToItemSystem(legacy) {
  const sys = _ep150_emptyMorphItemSystem();

  sys.description = legacy.description ?? "";
  sys.img = legacy.img ?? "";
  sys.type = legacy.type ?? "";
  sys.dur = legacy.dur ?? null;
  sys.insight = legacy.insight ?? null;
  sys.moxie = legacy.moxie ?? null;
  sys.vigor = legacy.vigor ?? null;
  sys.flex = legacy.flex ?? null;

  _ep150_applyMovement(sys, legacy.movement1, "move1", true);
  _ep150_applyMovement(sys, legacy.movement2, "move2", false);
  _ep150_applyMovement(sys, legacy.movement3, "move3", false);

  return sys;
}

function _ep150_applyMovement(sys, legacyMove, key, defaultActive) {
  if (!sys.movement?.[key]) return;

  const hasData =
    legacyMove &&
    (legacyMove.type != null || legacyMove.base != null || legacyMove.full != null);

  sys.movement[key].active = hasData ? true : defaultActive;
  sys.movement[key].type = legacyMove?.type ?? sys.movement[key].type;
  sys.movement[key].base = legacyMove?.base ?? sys.movement[key].base;
  sys.movement[key].full = legacyMove?.full ?? sys.movement[key].full;
}

function _ep150_emptyMorphItemSystem() {
  return {
    description: "",
    img: "",
    customToken: null,
    type: "",
    dur: null,
    insight: null,
    moxie: null,
    vigor: null,
    flex: null,
    movement: {
      move1: { label: "1.", active: true, type: null, base: null, full: null },
      move2: { label: "2.", active: false, type: null, base: null, full: null },
      move3: { label: "3.", active: false, type: null, base: null, full: null },
      move4: { label: "4.", active: false, type: null, base: null, full: null },
      move5: { label: "5.", active: false, type: null, base: null, full: null },
      move6: { label: "6.", active: false, type: null, base: null, full: null },
      move7: { label: "7.", active: false, type: null, base: null, full: null },
      move8: { label: "8.", active: false, type: null, base: null, full: null },
      move9: { label: "9.", active: false, type: null, base: null, full: null },
      move10: { label: "10.", active: false, type: null, base: null, full: null },
    },
    ware: {
      ware1: { label: "1.", value: "" },
      ware2: { label: "2.", value: "" },
      ware3: { label: "3.", value: "" },
      ware4: { label: "4.", value: "" },
      ware5: { label: "5.", value: "" },
      ware6: { label: "6.", value: "" },
      ware7: { label: "7.", value: "" },
      ware8: { label: "8.", value: "" },
      ware9: { label: "9.", value: "" },
      ware10: { label: "10.", value: "" },
    },
    flaws: {
      flaw1: { label: "1.", value: "" },
      flaw2: { label: "2.", value: "" },
      flaw3: { label: "3.", value: "" },
      flaw4: { label: "4.", value: "" },
      flaw5: { label: "5.", value: "" },
      flaw6: { label: "6.", value: "" },
      flaw7: { label: "7.", value: "" },
      flaw8: { label: "8.", value: "" },
      flaw9: { label: "9.", value: "" },
      flaw10: { label: "10.", value: "" },
    },
    traits: {
      trait1: { label: "1.", value: "" },
      trait2: { label: "2.", value: "" },
      trait3: { label: "3.", value: "" },
      trait4: { label: "4.", value: "" },
      trait5: { label: "5.", value: "" },
      trait6: { label: "6.", value: "" },
      trait7: { label: "7.", value: "" },
      trait8: { label: "8.", value: "" },
      trait9: { label: "9.", value: "" },
      trait10: { label: "10.", value: "" },
    },
  };
}

export async function migrationPre170(startMigration, endMigration) {
  const latestUpdate = "1.7";
  if (!startMigration) return { endMigration: false };

  const ACTOR_TYPES = new Set(["character"]);

  const actors = game.actors.filter(a => ACTOR_TYPES.has(a.type));
  const total = actors.length || 1;

  const uiBar = epCreateProgressDialog(`EP Migration ${latestUpdate}`);
  uiBar.set(0, "Preparing migration…", `0/${total}`);

  let doneCount = 0;

  for (let i = 0; i < actors.length; i++) {
    if (uiBar.state.cancelled) {
      uiBar.fail(`Migration cancelled (${doneCount}/${total})`);
      return { endMigration: false };
    }

    const actor = actors[i];

    uiBar.set(
      Math.floor((doneCount / total) * 100),
      `Processing: ${actor.name}`,
      `${doneCount + 1}/${total}`
    );

    await actor.update({ "flags.eclipsephase.migrating": true });

    try {
      if (actor.type === "character") {
        const idResult = await _ep170_createIdsFromLegacy(actor);

        if (idResult.createdIds.length) {
          await actor.update({
            "system.activeID": idResult.createdIds[0]
          });
        }

        console.log(
          `[EP Migration ${latestUpdate}] ${actor.name}: created ids=${(idResult?.createdIds ?? []).join(", ")}`
        );

        await _ep170_deleteLegacyIdData(actor);

        console.log(
          `[EP Migration ${latestUpdate}] ${actor.name}: deleted legacy ego.ids data`
        );
      }
    } catch (err) {
      console.error(`[EP Migration ${latestUpdate}] ${actor.name}: migration failed`, err);
    }

    await actor.update({
      "flags.eclipsephase.defaultMorphAdded": true,
      "flags.eclipsephase.defaultIdAdded": true,
      "flags.eclipsephase.migrating": false
    });

    doneCount++;

    uiBar.set(
      Math.floor((doneCount / total) * 100),
      `Processed: ${actor.name}`,
      `${doneCount}/${total}`
    );

    if (uiBar.state.cancelled) {
      uiBar.fail(`Migration cancelled (${doneCount}/${total})`);
      return { endMigration: false };
    }
  }

  await game.settings.set("eclipsephase", "migrationVersion", latestUpdate);
  uiBar.done(`Migration finished (${doneCount}/${total})`);
  return { endMigration: true };
}

// Migrates actor.system.ego.ids.id1-5 into embedded Items of type "id", rewriting
// actor.system.ego.idSelected from "id1" etc. to the new embedded item's id.
async function _ep170_createIdsFromLegacy(actor) {
  const ego = actor.system?.ego ?? {};
  const legacyIds = ego.ids ?? {};
  const selectedLegacyKey = ego.idSelected ?? null;

  const idKeys = ["id1", "id2", "id3", "id4", "id5"];
  const docsToCreate = [];
  const keyToIndex = new Map();

  for (const key of idKeys) {
    const legacyId = legacyIds[key];
    if (!legacyId) continue;

    const rep = legacyId.rep ?? {};
    const hasAnyRepValue = Object.values(rep).some((r) => {
      const v = r?.value;
      return v !== null && v !== undefined && v !== "";
    });

    const hasMeaningfulName =
      legacyId.name &&
      legacyId.name !== "none" &&
      legacyId.name.trim() !== "";

    if (!hasMeaningfulName && !hasAnyRepValue) continue;

    const systemData = _ep170_mapLegacyIdToItemSystem(legacyId);

    keyToIndex.set(key, docsToCreate.length);
    docsToCreate.push({
      name: legacyId.name || "ID",
      type: "id",
      system: systemData
    });
  }

  if (!docsToCreate.length) {
    return { createdIds: [], keyToItemId: {} };
  }

  const created = await actor.createEmbeddedDocuments("Item", docsToCreate);
  const createdIds = created.map((d) => d.id);

  const keyToItemId = {};
  for (const [key, idx] of keyToIndex.entries()) {
    keyToItemId[key] = createdIds[idx];
  }

  if (selectedLegacyKey && keyToItemId[selectedLegacyKey]) {
    await actor.update({
      "system.ego.idSelected": keyToItemId[selectedLegacyKey]
    });
  } else if (createdIds.length) {
    await actor.update({
      "system.ego.idSelected": createdIds[0]
    });
  }

  return { createdIds, keyToItemId };
}

// Deletes the old legacy ID structure after migration.
async function _ep170_deleteLegacyIdData(actor) {
  await actor.update({
    "system.ego.ids": foundry.data.operators.ForcedDeletion
  });
}

// Maps one legacy ego.ids.idX object to the new Item(type="id").system structure.
function _ep170_mapLegacyIdToItemSystem(legacyId) {
  return {
    tags: [],
    additionalSystems: {},
    description: "",
    active: true,
    displayCategory: "",
    updated: "",
    rep: _ep170_fullIdRep(legacyId.rep ?? {})
  };
}

// Creates a fully populated rep object and overlays legacy values onto it.
function _ep170_fullIdRep(legacyRep = {}) {
  const rep = {
    "@-rep": {
      name: "ep2e.id.repType.@rep",
      value: null,
      small1: false,
      small2: false,
      small3: false,
      med1: false,
      med2: false,
      large: false
    },
    "c-rep": {
      name: "ep2e.id.repType.crep",
      value: null,
      small1: false,
      small2: false,
      small3: false,
      med1: false,
      med2: false,
      large: false
    },
    "f-rep": {
      name: "ep2e.id.repType.frep",
      value: null,
      small1: false,
      small2: false,
      small3: false,
      med1: false,
      med2: false,
      large: false
    },
    "g-rep": {
      name: "ep2e.id.repType.grep",
      value: null,
      small1: false,
      small2: false,
      small3: false,
      med1: false,
      med2: false,
      large: false
    },
    "i-rep": {
      name: "ep2e.id.repType.irep",
      value: null,
      small1: false,
      small2: false,
      small3: false,
      med1: false,
      med2: false,
      large: false
    },
    "r-rep": {
      name: "ep2e.id.repType.rrep",
      value: null,
      small1: false,
      small2: false,
      small3: false,
      med1: false,
      med2: false,
      large: false
    },
    "x-rep": {
      name: "ep2e.id.repType.xrep",
      value: null,
      small1: false,
      small2: false,
      small3: false,
      med1: false,
      med2: false,
      large: false
    }
  };

  for (const [key, value] of Object.entries(legacyRep)) {
    if (!rep[key]) continue;
    rep[key] = {
      ...rep[key],
      ...(value ?? {})
    };
  }

  return rep;
}

//A general item deleter
function itemDeletion(actor, itemID){
  let itemDelete = [itemID]
  actor.deleteEmbeddedDocuments("Item", itemDelete);
}

// Combined 1.9.5/1.9.6 migration: converts ego.languages to an array, refreshes stale Drone
// Rig/Affinity items, and harmonizes the vehicle Item schema with the morph Item schema.
export async function migrationPre196(startMigration, endMigration) {
  const latestUpdate = "1.9.6";
  if (!startMigration) return { endMigration: false };

  const actors = game.actors.filter(a => _ep25_ACTOR_TYPES.has(a.type));

  const targets = [];
  for (const actor of game.actors) {
    for (const item of actor.items.filter(i => i.type === "vehicle")) {
      targets.push({ actor, item });
    }
  }
  for (const item of game.items.filter(i => i.type === "vehicle")) {
    targets.push({ actor: null, item });
  }

  const total = actors.length + targets.length || 1;
  const uiBar = epCreateProgressDialog(`EP Migration ${latestUpdate}`);
  uiBar.set(0, "Preparing migration…", `0/${total}`);

  let doneCount = 0;

  const JAMMING_ITEMS = [
    { type: "ware", name: "Drone Rig", packId: "eclipsephase.ware", compendiumId: "z3tPlA7ET15FGS3E", effectId: "DrRigJamPenalty1" },
    { type: "traits", name: "Drone Affinity", packId: "eclipsephase.traits", compendiumId: "MHw8AZ7y8yPoAkyQ", effectId: "DroneAffinityNoI" }
  ];

  for (const entry of JAMMING_ITEMS) {
    const pack = game.packs.get(entry.packId);
    const doc = pack ? await pack.getDocument(entry.compendiumId) : null;
    if (!doc) {
      console.error(`[EP Migration ${latestUpdate}] ${entry.name}: not found in ${entry.packId}, skipping replacement`);
      continue;
    }
    entry.sourceData = doc.toObject();
  }

  for (let i = 0; i < actors.length; i++) {
    if (uiBar.state.cancelled) {
      uiBar.fail(`Migration cancelled (${doneCount}/${total})`);
      return { endMigration: false };
    }

    const actor = actors[i];

    uiBar.set(
      Math.floor((doneCount / total) * 100),
      `Processing: ${actor.name}`,
      `${doneCount + 1}/${total}`
    );

    try {
      const legacyLanguages = actor.system?.ego?.languages;

      if (typeof legacyLanguages === "string") {
        const languageArray = legacyLanguages
          .split(",")
          .map(language => language.trim())
          .filter(language => language.length > 0);

        await actor.update({ "system.ego.languages": languageArray });

        console.log(
          `[EP Migration ${latestUpdate}] ${actor.name}: converted languages "${legacyLanguages}" -> [${languageArray.join(", ")}]`
        );
      }

      for (const entry of JAMMING_ITEMS) {
        if (!entry.sourceData) continue;

        const staleItems = actor.items.filter(item =>
          item.type === entry.type &&
          item.name === entry.name &&
          !item.effects.some(e => e.id === entry.effectId)
        );

        for (const staleItem of staleItems) {
          const replacement = foundry.utils.duplicate(entry.sourceData);
          replacement.sort = staleItem.sort;
          replacement.system.active = staleItem.system.active;
          if (entry.type === "ware") replacement.system.boundTo = staleItem.system.boundTo;

          await actor.deleteEmbeddedDocuments("Item", [staleItem.id]);
          await actor.createEmbeddedDocuments("Item", [replacement]);

          console.log(
            `[EP Migration ${latestUpdate}] ${actor.name}: replaced stale "${entry.name}" with the updated compendium version`
          );
        }
      }
    } catch (err) {
      console.error(`[EP Migration ${latestUpdate}] ${actor.name}: migration failed`, err);
    }

    doneCount++;

    uiBar.set(
      Math.floor((doneCount / total) * 100),
      `Processed: ${actor.name}`,
      `${doneCount}/${total}`
    );

    if (uiBar.state.cancelled) {
      uiBar.fail(`Migration cancelled (${doneCount}/${total})`);
      return { endMigration: false };
    }
  }

  for (const { actor, item } of targets) {
    if (uiBar.state.cancelled) {
      uiBar.fail(`Migration cancelled (${doneCount}/${total})`);
      return { endMigration: false };
    }

    const ownerLabel = actor ? actor.name : "World Items";

    uiBar.set(
      Math.floor((doneCount / total) * 100),
      `Processing: ${ownerLabel} - ${item.name}`,
      `${doneCount + 1}/${total}`
    );

    try {
      const sys = item.system;

      if (sys.type === "morph") {
        const newMovement = _ep196_convertMovementSlots(sys.movement, `${ownerLabel}/${item.name}`, latestUpdate);

        const morphData = {
          name: item.name,
          type: "morph",
          img: item.img,
          system: {
            description: sys.description ?? "",
            type: "synth",
            dur: _ep196_numOrNull(sys.dur),
            insight: _ep196_numOrNull(sys.pools?.ins?.max),
            moxie: _ep196_numOrNull(sys.pools?.mox?.max),
            vigor: _ep196_numOrNull(sys.pools?.vig?.max),
            flex: _ep196_numOrNull(sys.pools?.flex?.max),
            movement: newMovement
          }
        };

        if (actor) {
          if (actor.system?.activeJam === item.id) {
            await actor.update({ "system.activeJam": null });
            console.warn(`[EP Migration ${latestUpdate}] ${ownerLabel}: cleared activeJam reference to "${item.name}" before converting it away from the vehicle type.`);
          }
          await actor.deleteEmbeddedDocuments("Item", [item.id]);
          const [created] = await actor.createEmbeddedDocuments("Item", [morphData]);
          console.warn(`[EP Migration ${latestUpdate}] ${ownerLabel}: vehicle item "${item.name}" had system.type === "morph" and was converted into a real Morph item (new id ${created?.id}). Please review it.`);
        } else {
          await item.delete();
          const created = await Item.create(morphData);
          console.warn(`[EP Migration ${latestUpdate}] World Items: vehicle item "${item.name}" had system.type === "morph" and was converted into a real Morph item (new id ${created?.id}). Please review it.`);
        }
      } else {
        const update = { _id: item.id };

        update["system.vigor"] = _ep196_numOrNull(sys.pools?.vig?.max);
        update["system.moxie"] = _ep196_numOrNull(sys.pools?.mox?.max);
        update["system.insight"] = _ep196_numOrNull(sys.pools?.ins?.max);
        update["system.flex"] = _ep196_numOrNull(sys.pools?.flex?.max);
        update["system.threat"] = _ep196_numOrNull(sys.pools?.threat?.max);
        update["system.curVigor"] = _ep196_numOrNull(sys.pools?.vig?.current);
        update["system.curMoxie"] = _ep196_numOrNull(sys.pools?.mox?.current);
        update["system.curInsight"] = _ep196_numOrNull(sys.pools?.ins?.current);
        update["system.curFlex"] = _ep196_numOrNull(sys.pools?.flex?.current);
        update["system.curThreat"] = _ep196_numOrNull(sys.pools?.threat?.current);
        update["system.pools"] = foundry.data.operators.ForcedDeletion;

        update["system.movement"] = _ep196_convertMovementSlots(sys.movement, `${ownerLabel}/${item.name}`, latestUpdate);

        update["system.chassisType"] = sys.type;
        update["system.type"] = foundry.data.operators.ForcedDeletion;

        update["system.autoControl"] = foundry.data.operators.ForcedDeletion;
        update["system.controlType"] = foundry.data.operators.ForcedDeletion;

        if (actor) {
          await actor.updateEmbeddedDocuments("Item", [update]);
        } else {
          await item.update(update);
        }

        console.log(`[EP Migration ${latestUpdate}] ${ownerLabel}: migrated vehicle item "${item.name}" to the new schema (chassisType="${sys.type}")`);
      }
    } catch (err) {
      console.error(`[EP Migration ${latestUpdate}] ${ownerLabel}: migration failed for vehicle item "${item?.name}"`, err);
    }

    doneCount++;
    uiBar.set(
      Math.floor((doneCount / total) * 100),
      `Processed: ${ownerLabel}`,
      `${doneCount}/${total}`
    );

    if (uiBar.state.cancelled) {
      uiBar.fail(`Migration cancelled (${doneCount}/${total})`);
      return { endMigration: false };
    }
  }

  await game.settings.set("eclipsephase", "migrationVersion", latestUpdate);
  uiBar.done(`Migration finished (${doneCount}/${total})`);
  return { endMigration: true };
}

function _ep196_numOrNull(v) {
  return (v === null || v === undefined || v === "") ? null : Number(v);
}

// Converts an old 4-slot {speed,type} vehicle movement object into the new 10-slot
// {label,active,type,base,full} shape shared with morph items.
function _ep196_convertMovementSlots(oldMovement, contextLabel, latestUpdate) {
  const newMovement = {};
  for (let i = 1; i <= 10; i++) {
    newMovement["move" + i] = { label: `${i}.`, active: i === 1, type: null, base: null, full: null };
  }

  if (!oldMovement) return newMovement;

  let firstMigratedKey = null;
  for (let i = 1; i <= 4; i++) {
    const oldSlot = oldMovement[String(i)];
    if (!oldSlot || !oldSlot.speed) continue;

    const key = "move" + i;
    let type = oldSlot.type || null;
    if (typeof type === "string" && type.startsWith("{{localize")) {
      type = "boat";
    }
    newMovement[key].type = type;

    const parts = String(oldSlot.speed).split("/");
    const base = parts.length === 2 ? parts[0].trim() : "";
    const full = parts.length === 2 ? parts[1].trim() : "";
    if (base !== "" && full !== "" && Number.isFinite(Number(base)) && Number.isFinite(Number(full))) {
      newMovement[key].base = Number(base);
      newMovement[key].full = Number(full);
    } else {
      newMovement[key].base = null;
      newMovement[key].full = null;
      console.warn(`[EP Migration ${latestUpdate}] ${contextLabel}: movement slot ${i} speed "${oldSlot.speed}" could not be parsed as "base/full" - left blank for manual review.`);
    }

    if (!firstMigratedKey) firstMigratedKey = key;
  }

  if (firstMigratedKey) {
    for (const key of Object.keys(newMovement)) newMovement[key].active = false;
    newMovement[firstMigratedKey].active = true;
  }

  return newMovement;
}

// Repairs a blank/invalid active-morph system.type from pre-1.5 legacy data, and fixes
// already-placed Aversion trait Items (see _ep200_resolveLegacyMorphType/_ep200_fixCollidingAversionTraits).
export async function migrationPre200(startMigration, endMigration) {
  const latestUpdate = "2.0";
  if (!startMigration) return { endMigration: false };

  const ACTOR_TYPES = new Set(["character", "npc", "goon"]);
  const actors = game.actors.filter(a => ACTOR_TYPES.has(a.type));

  const total = actors.length || 1;
  const uiBar = epCreateProgressDialog(`EP Migration ${latestUpdate}`);
  uiBar.set(0, "Preparing migration…", `0/${total}`);

  let doneCount = 0;

  for (const actor of actors) {
    if (uiBar.state.cancelled) {
      uiBar.fail(`Migration cancelled (${doneCount}/${total})`);
      return { endMigration: false };
    }

    uiBar.set(
      Math.floor((doneCount / total) * 100),
      `Processing: ${actor.name}`,
      `${doneCount + 1}/${total}`
    );

    try {
      const activeMorphId = actor.system?.activeMorph;
      const activeMorph = activeMorphId ? actor.items.get(activeMorphId) : null;

      if (activeMorph) {
        const legacyType = _ep200_resolveLegacyMorphType(actor);
        const currentType = activeMorph.system?.type;

        if (legacyType && legacyType !== currentType) {
          await actor.updateEmbeddedDocuments("Item", [{ _id: activeMorph.id, "system.type": legacyType }]);
          console.log(`[EP Migration ${latestUpdate}] ${actor.name}: corrected active morph "${activeMorph.name}" type "${currentType || "(blank)"}" -> "${legacyType}" (recovered from legacy data)`);
        } else if (!legacyType && !["bio", "synth", "info"].includes(currentType)) {
          console.warn(`[EP Migration ${latestUpdate}] ${actor.name}: active morph "${activeMorph.name}" has an invalid type "${currentType}" but no legacy data could be recovered to fix it - please check manually`);
        }
      }
    } catch (err) {
      console.error(`[EP Migration ${latestUpdate}] ${actor.name}: migration failed`, err);
    }

    try {
      await _ep200_fixCollidingAversionTraits(actor, latestUpdate);
    } catch (err) {
      console.error(`[EP Migration ${latestUpdate}] ${actor.name}: aversion-trait fix failed`, err);
    }

    try {
      await _ep200_migrateArmorToBoundBodies(actor, latestUpdate);
    } catch (err) {
      console.error(`[EP Migration ${latestUpdate}] ${actor.name}: armor body-binding failed`, err);
    }

    doneCount++;
    uiBar.set(
      Math.floor((doneCount / total) * 100),
      `Processed: ${actor.name}`,
      `${doneCount}/${total}`
    );
  }

  await game.settings.set("eclipsephase", "migrationVersion", latestUpdate);
  uiBar.done(`Migration finished (${doneCount}/${total})`);
  return { endMigration: true };
}

// Applies preCreateActor's Prototype Token bar/display defaults to actors that already existed.
// Tokens already placed on scenes keep their own copy and are not retroactively updated.
export async function migrationPre215(startMigration, endMigration) {
  const latestUpdate = "2.1.5";
  if (!startMigration) return { endMigration: false };

  const ACTOR_TYPES = new Set(["character", "npc", "goon"]);
  const actors = game.actors.filter(a => ACTOR_TYPES.has(a.type));

  const total = actors.length || 1;
  const uiBar = epCreateProgressDialog(`EP Migration ${latestUpdate}`);
  uiBar.set(0, "Preparing migration…", `0/${total}`);

  let doneCount = 0;

  for (const actor of actors) {
    if (uiBar.state.cancelled) {
      uiBar.fail(`Migration cancelled (${doneCount}/${total})`);
      return { endMigration: false };
    }

    uiBar.set(
      Math.floor((doneCount / total) * 100),
      `Processing: ${actor.name}`,
      `${doneCount + 1}/${total}`
    );

    try {
      const update = {
        "prototypeToken.bar1.attribute": "health.physical",
        "prototypeToken.displayBars": CONST.TOKEN_DISPLAY_MODES.HOVER
      };
      if (actor.type === "character") update["prototypeToken.bar2.attribute"] = "health.mental";
      await actor.update(update);
    } catch (err) {
      console.error(`[EP Migration ${latestUpdate}] ${actor.name}: prototype token bar defaults failed`, err);
    }

    doneCount++;
    uiBar.set(
      Math.floor((doneCount / total) * 100),
      `Processed: ${actor.name}`,
      `${doneCount}/${total}`
    );
  }

  await game.settings.set("eclipsephase", "migrationVersion", latestUpdate);
  uiBar.done(`Migration finished (${doneCount}/${total})`);
  return { endMigration: true };
}

// Damage defaults for the standard psi sleights, matched by name since they aren't localized.
const _ep25_SLEIGHT_DAMAGE = {
  "Psychic Stab": { target: "physical", d10: 2, d6: 0, bonus: 0 },
  "Nightmare": { target: "mental", d10: 2, d6: 0, bonus: 0 }
};

// Moves an actor's currently-selected archetype's flat influence2-6 fields into the new
// per-archetype subStrain.byArchetype.<label> bucket, and clears the old flat fields. Those keys
// left the schema in 2.3, so nothing refills them and the deletion is real work.
export function _ep25_migrateSubStrainByArchetype(actor) {
  const ARCHETYPES = new Set(["architect", "beast", "haunter", "stranger", "xenomorph"]);
  const subStrain = actor.system?.subStrain;
  const label = subStrain?.label;
  if (!ARCHETYPES.has(label)) return null;

  const legacy = {};
  for (const key of ["influence2", "influence3", "influence4", "influence5", "influence6"]) {
    if (subStrain[key]) legacy[key] = subStrain[key];
  }
  if (!Object.keys(legacy).length) return null;

  const { ForcedDeletion } = foundry.data.operators;
  return {
    [`system.subStrain.byArchetype.${label}`]: legacy,
    "system.subStrain.influence2": new ForcedDeletion(),
    "system.subStrain.influence3": new ForcedDeletion(),
    "system.subStrain.influence4": new ForcedDeletion(),
    "system.subStrain.influence5": new ForcedDeletion(),
    "system.subStrain.influence6": new ForcedDeletion()
  };
}

// Adds the Cyberbrain marker effect to a pre-existing Cyberbrain or Core System Ware item, matched by name.
const _ep25_BRAIN_WARE_MARKERS = {
  "Cyberbrain": "flags.eclipsephase.grantsCyberbrain",
  "Core System": "flags.eclipsephase.grantsCyberbrain"
};

async function _ep25_addBrainWareMarker(item) {
  const markerKey = item.type === "ware" ? _ep25_BRAIN_WARE_MARKERS[item.name] : undefined;
  if (!markerKey) return;
  const hasMarker = item.effects.some(e => e.changes?.some(c => c.key === markerKey));
  if (hasMarker) return;
  const changes = [{ key: markerKey, value: "true", priority: null, type: "override" }];
  const effectData = { name: item.name, icon: "/icons/svg/mystery-man.svg", disabled: true, transfer: true, changes, flags: {}, system: { changes } };
  await item.createEmbeddedDocuments("ActiveEffect", [effectData]);
}

// The sub-strains the Ki module owns. The five Psi archetypes stay in system data.
const _ep25_KI_STRAINS = ["crucible", "redline", "signal", "ruin", "colony"];

// Moves an actor's Ki sub-strain choices out of system data and into the Ki module's flags,
// leaving the Psi archetypes where they are. Returns null when there is nothing to move, so an
// actor is only written to once and a second run finds nothing left to do.
export function _ep25_migrateKiSubStrain(actor) {
  const byArchetype = actor.system?.subStrain?.byArchetype ?? {};
  const update = {};

  for (const strain of _ep25_KI_STRAINS) {
    const stored = byArchetype[strain];
    if (!stored || !Object.keys(stored).length) continue;
    update[`flags.eclipsephase-ki.subStrain.${strain}`] = foundry.utils.deepClone(stored);
    update[`system.subStrain.byArchetype.${strain}`] = new foundry.data.operators.ForcedDeletion();
  }

  return Object.keys(update).length ? update : null;
}

// Every step that turns one actor into an update payload. The precheck below and the migration
// loop both walk this list, so a step added here is automatically offered as well as run - the
// two cannot drift apart. Steps that do not produce an actor update (the sleight damage and the
// brain marker backfills, which write embedded items) stay separate and are covered instead by
// the before23 condition on the trigger, which forces a full run for any world off 2.1.5.
export const _ep25_ACTOR_STEPS = [
  { label: "sub-strain per-archetype migration", map: _ep25_migrateSubStrainByArchetype },
  { label: "Ki sub-strain migration", map: _ep25_migrateKiSubStrain }
];

const _ep25_ACTOR_TYPES = new Set(["character", "npc", "goon"]);

// Whether any actor still has work waiting from one of the steps above. Ki data only ever
// reached a world through the unreleased 2.3 branch, so a world on the released line has
// nothing here and is not asked - it is sent through the full run by the trigger instead.
export function migrationPre25Needed() {
  return game.actors.some(actor => _ep25_ACTOR_TYPES.has(actor.type) &&
    _ep25_ACTOR_STEPS.some(step => step.map(actor) !== null));
}

export async function migrationPre25(startMigration, endMigration) {
  const latestUpdate = "2.5";
  if (!startMigration) return { endMigration: false };

  const ACTOR_TYPES = new Set(["character", "npc", "goon"]);
  const actors = game.actors.filter(a => ACTOR_TYPES.has(a.type));

  const total = actors.length || 1;
  const uiBar = epCreateProgressDialog(`EP Migration ${latestUpdate}`);
  uiBar.set(0, "Preparing migration…", `0/${total}`);

  let doneCount = 0;

  for (const actor of actors) {
    if (uiBar.state.cancelled) {
      uiBar.fail(`Migration cancelled (${doneCount}/${total})`);
      return { endMigration: false };
    }

    uiBar.set(
      Math.floor((doneCount / total) * 100),
      `Processing: ${actor.name}`,
      `${doneCount + 1}/${total}`
    );

    try {
      const updates = actor.items
        .filter(i => i.type === "aspect" && _ep25_SLEIGHT_DAMAGE[i.name] && !i.system.damage?.d10)
        .map(i => ({ _id: i.id, "system.damage": _ep25_SLEIGHT_DAMAGE[i.name] }));
      if (updates.length) await actor.updateEmbeddedDocuments("Item", updates);
    } catch (err) {
      console.error(`[EP Migration ${latestUpdate}] ${actor.name}: psi sleight damage backfill failed`, err);
    }

    try {
      for (const item of actor.items) await _ep25_addBrainWareMarker(item);
    } catch (err) {
      console.error(`[EP Migration ${latestUpdate}] ${actor.name}: brain ware marker backfill failed`, err);
    }

    for (const step of _ep25_ACTOR_STEPS) {
      try {
        const update = step.map(actor);
        if (update) await actor.update(update);
      } catch (err) {
        console.error(`[EP Migration ${latestUpdate}] ${actor.name}: ${step.label} failed`, err);
      }
    }

    doneCount++;
    uiBar.set(
      Math.floor((doneCount / total) * 100),
      `Processed: ${actor.name}`,
      `${doneCount}/${total}`
    );
  }

  await game.settings.set("eclipsephase", "migrationVersion", latestUpdate);
  uiBar.done(`Migration finished (${doneCount}/${total})`);
  return { endMigration: true };
}

/**
 * The repairs a drug's stored data needs to match the 2.7 schema, where a duration written as
 * free text becomes a span and a pack gains the dose counter it is bought with. Read from the
 * stored source rather than the prepared data, which repairs itself on every read and would
 * therefore always look migrated.
 * @param {Item} item - The drug item
 * @returns {Object|null} The system changes to apply, or null when it is already current
 */
function _ep27_drugRepairs(item) {
  return normaliseDrugSystem(item._source?.system ?? item.system);
}

const _ep27_DRUG_PACK = "eclipsephase.drugs-and-toxins";

/**
 * What every drug in the system's own compendium carries that a drug dragged before 2.7 lacks:
 * its blueprint effects, its conditional roll options, its wear-off stress and the check it calls
 * for, keyed by the drug's name. Effect ids and stats are dropped so each copy is created fresh.
 * @returns {Promise<Map<String, Object>>} Drug name to { effects, rollOptions, wearOff, useCheck }
 */
async function _ep27_drugBlueprints() {
  const catalogue = new Map();
  const pack = game.packs.get(_ep27_DRUG_PACK);
  if (!pack) return catalogue;

  for (const drug of await pack.getDocuments()) {
    const source = drug.toObject();
    catalogue.set(drug.name, {
      effects: (source.effects ?? []).map(({ _id, _stats, _key, ...effect }) => effect),
      rollOptions: source.system?.rollOptions ?? [],
      wearOff: source.system?.wearOff ?? null,
      useCheck: source.system?.useCheck ?? null,
      overTime: source.system?.overTime ?? null,
      healingAddition: source.system?.healingAddition ?? "",
      grants: source.system?.grants ?? [],
      addictionType: source.system?.addictionType ?? "",
      addictionMod: source.system?.addictionMod ?? null
    });
  }
  return catalogue;
}

/**
 * The 2.7 data a drug is missing compared with its compendium namesake: roll options when it has
 * none, a wear-off stress when it has no dice, a check when it calls for none, effects over time
 * when it has neither tick damage nor a growing modifier, a healing addition when it names none,
 * temporary traits when it grants none, an addiction type when it records none.
 * Only empty fields are filled, so a drug somebody gave values of their own keeps them.
 * @param {Item} item - The drug item, read with its repairs applied
 * @param {Map<String, Object>} catalogue - What _ep27_drugBlueprints read
 * @returns {Object|null} The system changes to apply, or null when nothing is missing
 */
function _ep27_missingDrugData(item, catalogue) {
  const known = catalogue.get(item.name);
  if (!known) return null;
  const system = item.system ?? {};
  const update = {};
  const hasDice = value => !!(Number(value?.d10) || Number(value?.d6) || Number(value?.bonus));

  if (!(system.rollOptions?.length) && known.rollOptions.length) update.rollOptions = foundry.utils.deepClone(known.rollOptions);
  if (!hasDice(system.wearOff) && hasDice(known.wearOff)) update.wearOff = foundry.utils.deepClone(known.wearOff);
  if (!system.useCheck?.aptitude && known.useCheck?.aptitude) update.useCheck = foundry.utils.deepClone(known.useCheck);
  const overTime = value => hasDice(value?.damage) || !!Number(value?.modifier);
  if (!overTime(system.overTime) && overTime(known.overTime)) update.overTime = foundry.utils.deepClone(known.overTime);
  if (!system.healingAddition && known.healingAddition) update.healingAddition = known.healingAddition;
  if (!(system.grants?.length) && known.grants?.length) update.grants = foundry.utils.deepClone(known.grants);
  const addictive = type => ["physical", "mental", "both"].includes(type);
  if (!addictive(system.addictionType) && addictive(known.addictionType)) {
    update.addictionType = known.addictionType;
    if (system.addictionMod === null || system.addictionMod === undefined || system.addictionMod === "" || system.addictionMod === "-") update.addictionMod = known.addictionMod;
  }
  return Object.keys(update).length ? update : null;
}

// Book corrections (errata 1.3/1.4 and the Core tables) made to drugs that may already sit on a
// sheet, as item update paths. Each replaces only the exact old value, so a value somebody changed
// by hand stays.
const _ep27_TOXIN_ICON = "systems/eclipsephase/resources/icons/toxic-512.png";
const _ep27_DRUG_ICON = "systems/eclipsephase/resources/icons/drug.png";
const _ep27_DRUG_ERRATA = {
  "Bananas Furiosas": ({ system }) => system.duration?.value === 1 && system.duration?.units === "days" ? { "system.duration": { ...system.duration, value: 8, units: "hours" } } : null,
  "Nervex": ({ system }) => !Number(system.duration?.value) ? { "system.duration": { ...system.duration, value: 10, units: "minutes" } } : null,
  "Xsense": ({ system, img }) => {
    const update = {};
    if (system.category === "toxin") update["system.category"] = "drug";
    if (img === _ep27_TOXIN_ICON) update.img = _ep27_DRUG_ICON;
    return Object.keys(update).length ? update : null;
  },
  "Psi-Opener": ({ system }) => system.cost === "minor" ? { "system.cost": "rare" } : null,
  "Psi-Kick": ({ system }) => system.cost === "minor" ? { "system.cost": "rare" } : null,
  "Brutalitea": ({ system }) => typeof system.description === "string" && system.description.includes("+3 DR") ? { "system.description": system.description.replace("+3 DR", "+8 DR") } : null,
  "Aggro": ({ system }) => {
    const options = system.rollOptions ?? [];
    const other = options.find(option => option.id === "otherSocial");
    if (!other || other.appliesTo?.includes("provoke")) return null;
    return { "system.rollOptions": options.map(option => option === other ? { ...option, appliesTo: [...(option.appliesTo ?? []), "provoke"] } : option) };
  }
};

/**
 * The book corrections a drug on a sheet still needs.
 * @param {Item} item - The drug item, read with its repairs applied
 * @returns {Object|null} The item update, or null when none is due
 */
export function _ep27_drugErrata(item) {
  return _ep27_DRUG_ERRATA[item.name]?.({ system: item.system ?? {}, img: item.img }) ?? null;
}

/**
 * Blueprint effects a drug carries that the book does not give it: Inhibitor's flat -30 to Psi,
 * which belongs only to a passed check. Matched exactly, so an effect of somebody's own stays.
 * @param {Item} item - The drug item
 * @returns {String[]|null} The ids of the effects to remove, or null when there are none
 */
export function _ep27_wrongBlueprints(item) {
  if (item.name !== "Inhibitor") return null;
  const wrong = Array.from(item.effects ?? []).filter(effect => {
    const changes = effect.changes ?? effect.system?.changes ?? [];
    return changes.length === 1 && changes[0].key === "system.skillsMox.psi.mod" && String(changes[0].value).trim() === "-30";
  });
  return wrong.length ? wrong.map(effect => effect.id) : null;
}

/**
 * The blueprint effects a drug dragged before 2.7 is missing. A dose copies the drug's own effects,
 * so a drug that has none does nothing when taken. Only a drug with no effects at all is filled,
 * by name from the compendium; one that already carries effects may be homebrew and is left alone.
 * @param {Item} item - The drug item
 * @param {Map<String, Object[]>} blueprints - What _ep27_drugBlueprints read
 * @returns {Object[]|null} The effects to add, or null when there is nothing to add
 */
function _ep27_missingBlueprints(item, blueprints) {
  if (Array.from(item.effects ?? []).length) return null;
  const effects = blueprints.get(item.name)?.effects;
  return effects?.length ? effects : null;
}

/**
 * Whether any drug in the world still carries data from before the 2.7 schema or lacks the
 * blueprint effects its compendium entry has.
 * @returns {Promise<Boolean>} True when at least one drug needs work
 */
// The effect each piece of defensive ware reports itself through, so doses can tell it is there.
const _ep27_DEFENSIVE_WARE = {
  "Toxin Filters": "system.additionalSystems.toxinFilters",
  "Nanophages": "system.additionalSystems.nanophages",
  "Digestive Symbiotes": "system.additionalSystems.digestiveSymbiotes",
  "Immunizers": "system.additionalSystems.immunizers"
};

/**
 * The effect a defensive ware item placed before 2.7 is missing, matched by name.
 * @param {Item} item - The item
 * @returns {Object|null} The effect data, or null when the item needs none
 */
export function _ep27_missingWareMarker(item) {
  const key = item.type === "ware" ? _ep27_DEFENSIVE_WARE[item.name] : undefined;
  if (!key) return null;
  if (Array.from(item.effects ?? []).some(effect => effect.changes?.some(change => change.key === key))) return null;
  const changes = [{ key, value: true, priority: null, type: "override" }];
  return { name: item.name, img: "/icons/svg/mystery-man.svg", disabled: false, transfer: true, changes, flags: {}, system: { changes } };
}

/**
 * The roll options each ware in the system compendium carries, by name.
 * @returns {Promise<Map<String, Object[]>>} The options, for ware that has any
 */
async function _ep27_wareOptions() {
  const catalogue = new Map();
  const pack = game.packs.get("eclipsephase.ware");
  if (!pack) return catalogue;
  for (const ware of await pack.getDocuments()) {
    const options = ware.system?.rollOptions;
    if (Array.isArray(options) && options.length) catalogue.set(ware.name, options);
  }
  return catalogue;
}

/**
 * The roll options a ware placed before 2.7 is missing, from its compendium namesake. Ware that
 * already carries options of its own keeps them.
 * @param {Item} item - The item
 * @param {Map<String, Object[]>} catalogue - What _ep27_wareOptions read
 * @returns {Object[]|null} The options to add, or null when there is nothing to add
 */
export function _ep27_missingWareOptions(item, catalogue) {
  if (item.type !== "ware" || item.system?.rollOptions?.length) return null;
  const options = catalogue.get(item.name);
  return options ? foundry.utils.deepClone(options) : null;
}

/**
 * Flags every player whose character carries ware still waiting for its special skills, so their
 * own client asks them on their next login.
 * @returns {Promise<void>} Resolves once every player is flagged
 */
async function _ep27_flagWareSetup() {
  for (const actor of game.actors.filter(entry => entry.type === "character" && wareAwaitingSetup(entry).length)) {
    for (const user of game.users.filter(entry => !entry.isGM && actor.testUserPermission(entry, "OWNER"))) {
      await user.setFlag("eclipsephase", "pendingWareSetup", true);
    }
  }
}

export async function migrationPre27Needed() {
  const blueprints = await _ep27_drugBlueprints();
  const wareOptions = await _ep27_wareOptions();
  const needs = item => (item.type === "drug"
    && (_ep27_drugRepairs(item) !== null || _ep27_missingBlueprints(item, blueprints) !== null || _ep27_missingDrugData(item, blueprints) !== null
      || _ep27_drugErrata(item) !== null || _ep27_wrongBlueprints(item) !== null))
    || _ep27_missingWareMarker(item) !== null
    || _ep27_missingWareOptions(item, wareOptions) !== null;
  return game.items.some(needs) || game.actors.some(actor => actor.items.some(needs));
}

/**
 * Rewrites every drug in the world into the 2.7 schema: the world's own items, every actor's
 * embedded ones and the world's item compendiums. A duration that cannot be read lands as
 * open-ended instead of stopping the run. A drug without effects gets the blueprints of its
 * compendium namesake, so a dose of it does what a fresh one from the compendium does.
 * @param {Boolean} startMigration - Whether the user confirmed the migration
 * @returns {Promise<Object>} Whether the closing notice is due
 */
export async function migrationPre27(startMigration) {
  const latestUpdate = "2.7";
  if (!startMigration) return { endMigration: false };

  const blueprints = await _ep27_drugBlueprints();

  await forEachItem(async item => {
    const repairs = _ep27_drugRepairs(item);
    if (repairs) {
      const update = {};
      for (const [key, value] of Object.entries(repairs)) update[`system.${key}`] = value;
      await item.update(update);
    }

    const missing = _ep27_missingBlueprints(item, blueprints);
    if (missing) await item.createEmbeddedDocuments("ActiveEffect", foundry.utils.deepClone(missing));

    const data = _ep27_missingDrugData(item, blueprints);
    if (data) {
      const update = {};
      for (const [key, value] of Object.entries(data)) update[`system.${key}`] = value;
      await item.update(update);
    }

    const errata = _ep27_drugErrata(item);
    if (errata) await item.update(errata);

    const wrong = _ep27_wrongBlueprints(item);
    if (wrong) await item.deleteEmbeddedDocuments("ActiveEffect", wrong);
  }, {
    label: `EP Migration ${latestUpdate}`,
    filter: item => item.type === "drug",
    includeCompendiums: true
  });

  const wareOptions = await _ep27_wareOptions();
  await forEachItem(async item => {
    const marker = _ep27_missingWareMarker(item);
    if (marker) await item.createEmbeddedDocuments("ActiveEffect", [marker]);
    const options = _ep27_missingWareOptions(item, wareOptions);
    if (options) await item.update({ "system.rollOptions": options });
  }, {
    label: `EP Migration ${latestUpdate}`,
    filter: item => item.type === "ware",
    includeCompendiums: true
  });
  await _ep27_flagWareSetup();

  await game.settings.set("eclipsephase", "migrationVersion", latestUpdate);
  return { endMigration: true };
}

// The system compendiums that carry weapons.
const _ep28_WEAPON_PACKS = ["eclipsephase.weapons", "eclipsephase.diemens-homebrew-items"];

/**
 * The armour type each weapon in the system compendiums names per mode, by weapon name.
 * @returns {Promise<Map<String, Object>>} mode1 and mode2 armour types, per weapon name
 */
async function _ep28_weaponArmor() {
  const catalogue = new Map();
  for (const id of _ep28_WEAPON_PACKS) {
    const pack = game.packs.get(id);
    if (!pack) continue;
    for (const weapon of await pack.getDocuments()) {
      if (weapon.type !== "rangedWeapon" && weapon.type !== "ccWeapon") continue;
      const source = weapon._source?.system ?? weapon.system ?? {};
      catalogue.set(weapon.name, { mode1: source.mode1?.armorused, mode2: source.mode2?.armorused });
    }
  }
  return catalogue;
}

/**
 * The armour type a weapon placed before 2.8 is missing per mode: its compendium namesake's,
 * otherwise the one its damage meets by default. A mode that names one keeps it.
 * @param {Item} item - The item
 * @param {Map<String, Object>} catalogue - What _ep28_weaponArmor read
 * @returns {Object|null} The item update, or null when nothing is missing
 */
export function _ep28_missingArmorUsed(item, catalogue) {
  if (item.type !== "rangedWeapon" && item.type !== "ccWeapon") return null;
  const source = item._source?.system ?? item.system ?? {};
  const update = {};
  for (const mode of ["mode1", "mode2"]) {
    if (source[mode]?.armorused) continue;
    update[`system.${mode}.armorused`] = catalogue.get(item.name)?.[mode] || defaultArmorUsed(item);
  }
  return Object.keys(update).length ? update : null;
}

// The change through which the Psi Armor sleight reports itself, so mental armour can be counted.
const _ep28_PSI_ARMOR_KEY = "system.mods.psiArmor";

/**
 * The marker a Psi Armor sleight placed before 2.8 is missing, matched by name.
 * @param {Item} item - The item
 * @returns {Object|null} The effect data, or null when the item needs none
 */
export function _ep28_missingPsiArmorMarker(item) {
  if (item.type !== "aspect" || item.name !== "Psi Armor") return null;
  if (Array.from(item.effects ?? []).some(effect => (effect.changes ?? effect.system?.changes ?? []).some(change => change.key === _ep28_PSI_ARMOR_KEY))) return null;
  const changes = [{ key: _ep28_PSI_ARMOR_KEY, value: "true", priority: null, type: "override" }];
  return { name: item.name, img: "/icons/svg/mystery-man.svg", disabled: false, transfer: true, changes, flags: {}, system: { changes } };
}

/**
 * Gives every weapon in the world the armour type its damage meets, per mode, and every Psi Armor
 * sleight its marker: the world's own items, every actor's embedded ones and the world's item
 * compendiums.
 * @param {Boolean} startMigration - Whether the user confirmed the migration
 * @returns {Promise<Object>} Whether the closing notice is due
 */
export async function migrationPre28(startMigration) {
  const latestUpdate = "2.8";
  if (!startMigration) return { endMigration: false };

  const catalogue = await _ep28_weaponArmor();
  await forEachItem(async item => {
    const update = _ep28_missingArmorUsed(item, catalogue);
    if (update) await item.update(update);
  }, {
    label: `EP Migration ${latestUpdate}`,
    filter: item => item.type === "rangedWeapon" || item.type === "ccWeapon",
    includeCompendiums: true
  });

  await forEachItem(async item => {
    const marker = _ep28_missingPsiArmorMarker(item);
    if (marker) await item.createEmbeddedDocuments("ActiveEffect", [marker]);
  }, {
    label: `EP Migration ${latestUpdate}`,
    filter: item => item.type === "aspect",
    includeCompendiums: true
  });

  await game.settings.set("eclipsephase", "migrationVersion", latestUpdate);
  return { endMigration: true };
}

// The system compendiums that carry ammunition and grenades.
const _ep285_MUNITION_PACKS = ["eclipsephase.ammo", "eclipsephase.grenades"];

/**
 * The armour type and payload each munition in the system compendiums names, by type and name.
 * @returns {Promise<Map<String, Object>>} armorused and payload, per "type:name"
 */
async function _ep285_munitions() {
  const catalogue = new Map();
  for (const id of _ep285_MUNITION_PACKS) {
    const pack = game.packs.get(id);
    if (!pack) continue;
    for (const munition of await pack.getDocuments()) {
      if (munition.type !== "ammo" && munition.type !== "grenade") continue;
      const source = munition._source?.system ?? munition.system ?? {};
      catalogue.set(`${munition.type}:${munition.name}`, { armorused: source.armorused, payload: source.payload, cloud: source.cloud === true, cloudColor: source.cloudColor });
    }
  }
  return catalogue;
}

/**
 * What a weapon, ammunition or grenade placed before 2.8.5 needs: ranges in metres, areas read from
 * their text, a munition's armour type out of the key the old sheet wrote, its payload's vector in
 * place of the delivery it named, and what its compendium namesake says about armour, payload and
 * forming a cloud where the item says nothing. A range that cannot be
 * read is left as it is and reported instead.
 * @param {Item} item - The item
 * @param {Map<String, Object>} catalogue - What _ep285_munitions read
 * @returns {Object|null} update (item update or null) and unreadable (the ranges left as text)
 */
export function _ep285_weaponUpdate(item, catalogue) {
  if (!["rangedWeapon", "ammo", "grenade"].includes(item.type)) return null;
  const source = item._source?.system ?? item.system ?? {};
  const update = {};
  const unreadable = [];
  for (const [path, value] of Object.entries(weaponDataRepairs(item.type, source))) {
    if (path.endsWith(".range") && value === null) {
      const text = String(foundry.utils.getProperty(source, path) ?? "").trim();
      if (text) unreadable.push(text);
      if (text) continue;
    }
    update[`system.${path}`] = value;
  }
  if (source.payload && "delivery" in source.payload) update["system.payload.delivery"] = new foundry.data.operators.ForcedDeletion();
  const namesake = catalogue.get(`${item.type}:${item.name}`);
  if (namesake) {
    if (item.type === "ammo" && !source.armorused && !("system.armorused" in update) && namesake.armorused) update["system.armorused"] = namesake.armorused;
    if (!source.payload?.enabled && namesake.payload?.enabled) update["system.payload"] = foundry.utils.deepClone(namesake.payload);
    if (namesake.cloud && source.cloud !== true) {
      update["system.cloud"] = true;
      if (namesake.cloudColor && !source.cloudColor) update["system.cloudColor"] = foundry.utils.deepClone(namesake.cloudColor);
    }
  }
  if (!Object.keys(update).length && !unreadable.length) return null;
  return { update: Object.keys(update).length ? update : null, unreadable };
}

// The system compendiums whose masks and suits keep substances out, and the keys their effects set.
const _ep285_SEAL_PACKS = ["eclipsephase.gear", "eclipsephase.armor", "eclipsephase.ware"];
const _ep285_SEAL_KEYS = ["system.additionalSystems.airSealed", "system.additionalSystems.skinSealed"];

/**
 * Whether an effect seals its bearer against a vector.
 * @param {Object} effect - The effect or its data
 * @returns {Boolean} True when one of its changes sets a seal
 */
function _ep285_seals(effect) {
  const changes = effect?.system?.changes ?? effect?.changes ?? [];
  return Array.from(changes).some(change => _ep285_SEAL_KEYS.includes(change.key));
}

/**
 * The sealing effects of the masks and suits in the system compendiums, by type and name.
 * @returns {Promise<Map<String, Object[]>>} The effects' data, per "type:name"
 */
async function _ep285_sealCatalogue() {
  const catalogue = new Map();
  for (const id of _ep285_SEAL_PACKS) {
    const pack = game.packs.get(id);
    if (!pack) continue;
    for (const item of await pack.getDocuments()) {
      const seals = Array.from(item.effects ?? []).filter(_ep285_seals).map(effect => {
        const data = typeof effect.toObject === "function" ? effect.toObject() : foundry.utils.deepClone(effect);
        delete data._id;
        return data;
      });
      if (seals.length) catalogue.set(`${item.type}:${item.name}`, seals);
    }
  }
  return catalogue;
}

/**
 * The sealing effects a mask or suit placed before 2.8.5 lacks, taken from its compendium namesake.
 * @param {Item} item - The item
 * @param {Map<String, Object[]>} catalogue - What _ep285_sealCatalogue read
 * @returns {Object[]} The effects' data to create, empty when it has them or has no namesake
 */
export function _ep285_sealEffects(item, catalogue) {
  const seals = catalogue.get(`${item.type}:${item.name}`);
  if (!seals || Array.from(item.effects ?? []).some(_ep285_seals)) return [];
  return seals.map(data => foundry.utils.deepClone(data));
}

// The sleight compendium whose entries say where a sleight works and what it leaves behind.
const _ep285_SLEIGHT_PACK = "eclipsephase.psi-sleights";
const _ep285_SLEIGHT_FIELDS = ["targetRule", "affects", "repeatPerSuperior", "landingRule", "condition", "rollOptions", "damage"];

/**
 * The gamma and epsilon sleights of the system compendium, by name: their target rule, who they
 * work on, whether superior successes repeat them, their options and their blueprint effects.
 * @returns {Promise<Map<String, Object>>} system (the fields above) and effects, per name
 */
async function _ep285_sleightCatalogue() {
  const catalogue = new Map();
  const pack = game.packs.get(_ep285_SLEIGHT_PACK);
  if (!pack) return catalogue;
  for (const sleight of await pack.getDocuments()) {
    if (sleight.type !== "aspect" || !["gamma", "epsilon"].includes(sleight.system?.psiType)) continue;
    const source = sleight._source?.system ?? {};
    const effects = Array.from(sleight.effects ?? []).map(effect => {
      const data = typeof effect.toObject === "function" ? effect.toObject() : foundry.utils.deepClone(effect);
      delete data._id;
      return data;
    });
    catalogue.set(sleight.name, { system: Object.fromEntries(_ep285_SLEIGHT_FIELDS.filter(field => field in source).map(field => [field, foundry.utils.deepClone(source[field])])), effects });
  }
  return catalogue;
}

/**
 * What a sleight placed before 2.8.5 needs: "Actions Turns" written as the action-turn key the
 * sheet knows, and from its compendium namesake the target rule, who it works on, its options, its
 * healing and its blueprint effects, where the sleight itself has none of them.
 * @param {Item} item - The item
 * @param {Map<String, Object>} catalogue - What _ep285_sleightCatalogue read
 * @returns {Object|null} update (item update or null) and effects (data to create), or null
 */
export function _ep285_sleightUpdate(item, catalogue) {
  if (item.type !== "aspect") return null;
  const source = item._source?.system ?? item.system ?? {};
  const update = {};
  if (source.duration === "Actions Turns") update["system.duration"] = "action";
  const namesake = catalogue.get(item.name);
  let effects = [];
  if (namesake) {
    for (const [field, value] of Object.entries(namesake.system)) {
      const own = source[field];
      if (field === "damage") {
        if (value?.mode === "heal" && own?.mode !== "heal") update["system.damage"] = foundry.utils.deepClone(value);
        continue;
      }
      const unset = own === undefined || own === null || (Array.isArray(own) && !own.length) || (field === "targetRule" && own === "any") || (field === "affects" && own === "target") || (["landingRule", "condition"].includes(field) && own === "none") || (field === "repeatPerSuperior" && own === false);
      if (unset && JSON.stringify(own) !== JSON.stringify(value)) update[`system.${field}`] = foundry.utils.deepClone(value);
    }
    if (!Array.from(item.effects ?? []).length) effects = namesake.effects.map(data => foundry.utils.deepClone(data));
  }
  if (!Object.keys(update).length && !effects.length) return null;
  return { update: Object.keys(update).length ? update : null, effects };
}

/**
 * Turns every weapon range in the world into metres and every munition's area text into a
 * structured area, fixes the munitions' armour type and fills payloads from the system
 * compendiums, gives masks and suits the effect that seals their wearer, and gives sleights their
 * target rule, options and blueprint effects from the system compendium: the world's own items,
 * every actor's embedded ones and the world's item compendiums. Ranges that cannot be read are
 * listed to the GM in one message.
 * @param {Boolean} startMigration - Whether the user confirmed the migration
 * @returns {Promise<Object>} Whether the closing notice is due
 */
export async function migrationPre285(startMigration) {
  const latestUpdate = "2.8.5";
  if (!startMigration) return { endMigration: false };

  const catalogue = await _ep285_munitions();
  const unreadable = [];
  await forEachItem(async item => {
    const result = _ep285_weaponUpdate(item, catalogue);
    if (!result) return;
    if (result.update) await item.update(result.update);
    for (const text of result.unreadable) unreadable.push(`${item.parent?.name ? `${item.parent.name}: ` : ""}${item.name} (${text})`);
  }, {
    label: `EP Migration ${latestUpdate}`,
    filter: item => ["rangedWeapon", "ammo", "grenade"].includes(item.type),
    includeCompendiums: true
  });

  const seals = await _ep285_sealCatalogue();
  await forEachItem(async item => {
    const effects = _ep285_sealEffects(item, seals);
    if (effects.length) await item.createEmbeddedDocuments("ActiveEffect", effects);
  }, {
    label: `EP Migration ${latestUpdate}`,
    filter: item => ["gear", "armor", "ware"].includes(item.type),
    includeCompendiums: true
  });

  const sleights = await _ep285_sleightCatalogue();
  await forEachItem(async item => {
    const result = _ep285_sleightUpdate(item, sleights);
    if (!result) return;
    if (result.update) await item.update(result.update);
    if (result.effects.length) await item.createEmbeddedDocuments("ActiveEffect", result.effects);
  }, {
    label: `EP Migration ${latestUpdate}`,
    filter: item => item.type === "aspect",
    includeCompendiums: true
  });

  if (unreadable.length) {
    await ChatMessage.create({
      whisper: game.users.filter(user => user.isGM).map(user => user.id),
      content: game.i18n.format("ep2e.migration.notice.unreadableRanges", { list: unreadable.map(entry => Handlebars.escapeExpression(entry)).join("<br>") })
    });
  }

  await game.settings.set("eclipsephase", "migrationVersion", latestUpdate);
  return { endMigration: true };
}

/**
 * The effect a TacNet placed before 2.9 lacks.
 * @param {Item} item - The item
 * @returns {Object[]} The effect's data to create, empty when it has it or is no TacNet
 */
export function _ep29_tacnetEffects(item) {
  if (item.type !== "gear" || item.name?.toLowerCase() !== "tacnet") return [];
  if (Array.from(item.effects ?? []).some(effect => Array.from(effect.system?.changes ?? effect.changes ?? []).some(change => [OLD_TACNET_KEY, TACNET_KEY].includes(change.key)))) return [];
  return [{ name: "TacNet", img: "icons/svg/aura.svg", type: "base", transfer: true, disabled: false, system: { changes: [{ key: OLD_TACNET_KEY, value: true, priority: null, type: "override" }] } }];
}

// The stamp of the conditions' migration: a world stamped 2.9 before the conditions came along picks
// them up once, without a dialog of its own.
export const CONDITIONS_MIGRATION = "2.9.0.1";

// The items that tell the system what they protect against, found by their book name, and the effect
// each of them gets.
const _EP29_MARKERS = [
  { type: "traits", name: "pain tolerance i", effect: "Pain Tolerance I", key: "system.additionalSystems.painTolerance", value: 1 },
  { type: "traits", name: "pain tolerance ii", effect: "Pain Tolerance II", key: "system.additionalSystems.painTolerance", value: 2 },
  { type: "ware", name: "anti-glare", effect: "Anti-Glare", key: "system.additionalSystems.antiGlare", value: true }
];

/**
 * The effect a Pain Tolerance trait or Anti-Glare ware is missing, telling the system what it
 * protects against.
 * @param {Item} item - The item
 * @returns {Object[]} The effect's data to create, empty when it has it or is none of them
 */
export function _ep29_markerEffects(item) {
  const marker = _EP29_MARKERS.find(entry => entry.type === item.type && entry.name === item.name?.trim().toLowerCase());
  if (!marker) return [];
  if (Array.from(item.effects ?? []).some(effect => Array.from(effect.system?.changes ?? effect.changes ?? []).some(change => change.key === marker.key))) return [];
  return [{ name: marker.effect, img: item.img, type: "base", transfer: true, disabled: false, system: { changes: [{ key: marker.key, value: marker.value, priority: null, type: "override" }] } }];
}

/**
 * The blueprint effects of a sleight whose modifier its compendium namesake now leaves as a
 * condition - Spam's -10 to all actions, now Impaired: effects that change nothing but that.
 * @param {Item} item - The item
 * @param {Map<String, Object>} catalogue - What _ep285_sleightCatalogue read
 * @returns {String[]} The ids of the effects to remove
 */
export function _ep29_replacedBlueprints(item, catalogue) {
  if (item.type !== "aspect" || catalogue.get(item.name)?.system?.condition !== "impaired") return [];
  return Array.from(item.effects ?? []).filter(effect => {
    const changes = Array.from(effect.system?.changes ?? effect.changes ?? []);
    return changes.length && changes.every(change => change.key === "system.mods.globalMod");
  }).map(effect => effect.id ?? effect._id);
}

/**
 * Gives every Pain Tolerance trait and Anti-Glare ware the effect it is missing, and every sleight
 * the condition or special effect its compendium namesake now leaves on its target - in place of
 * the plain modifier it carried before.
 * @param {Object} [options] - silent: without a progress bar, for a world catching up
 * @returns {Promise<void>}
 */
export async function migrationPre29Conditions({ silent = false } = {}) {
  const sleights = await _ep285_sleightCatalogue();
  await forEachItem(async item => {
    if (item.type === "aspect") {
      const stale = _ep29_replacedBlueprints(item, sleights);
      if (stale.length) await item.deleteEmbeddedDocuments("ActiveEffect", stale);
      const result = _ep285_sleightUpdate(item, sleights);
      if (result?.update) await item.update(result.update);
      return;
    }
    const effects = _ep29_markerEffects(item);
    if (effects.length) await item.createEmbeddedDocuments("ActiveEffect", effects);
  }, { label: "Migration 2.9", filter: item => ["traits", "ware", "aspect"].includes(item.type), includeCompendiums: true, silent });
  await game.settings.set("eclipsephase", "migrationVersion", CONDITIONS_MIGRATION);
}

// A world stamped with it has its characters' items placed with the inventory.
export const INVENTORY_MIGRATION = "2.9.0.2";

/**
 * Places every character's carried items with the inventory on bodies: what was at hand goes onto
 * the sleeved morph, everything else into the Stash, and an item whose body is gone into the Stash.
 * Items that already have a place keep it, so it can run again. Covers the unlinked tokens of
 * characters too.
 * @returns {Promise<void>}
 */
export async function migrationPre30Inventory() {
  const actors = game.actors.filter(actor => actor.type === "character");
  for (const scene of game.scenes?.contents ?? []) {
    for (const token of scene.tokens?.contents ?? scene.tokens ?? []) {
      if (!token.actorLink && token.actor?.type === "character") actors.push(token.actor);
    }
  }
  await runOverDocuments(actors, async actor => {
    const updates = carriedItemPlacements(actor.items, actor.system?.activeMorph);
    if (updates.length) await actor.updateEmbeddedDocuments("Item", updates);
  }, "Migration 3.0", true);
  await game.settings.set("eclipsephase", "migrationVersion", INVENTORY_MIGRATION);
}

// The last migration step: a world stamped with it has nobody left jamming the retired way.
export const JAM_MIGRATION = "2.9.0.3";

/**
 * Brings an actor that was jamming the retired way - its sheet turned into the jammed body - back
 * into its own body: its damage, wounds and pools return from where they were put aside, the jammed
 * body keeps what it took, and each body has its own conditions again.
 * @param {Actor} actor - The actor
 * @returns {Promise<void>}
 */
export async function endRetiredJam(actor) {
  const backup = actor.flags?.eclipsephase?.jamHealthBackup;
  const jammed = actor.items.get(actor.system?.activeJam);
  const update = { "system.activeJam": null };
  if (backup) {
    if (jammed) {
      await keepBodyDamage(jammed, actor.system.health.physical.value, actor.system.physical.wounds);
      await setAsideBodyConditions(actor, jammed);
      await bringBackBodyConditions(actor, actor.items.get(actor.system.activeMorph));
    }
    const egoFlex = Number(actor.system.ego?.egoFlex) || 0;
    Object.assign(update, {
      "system.health.physical.value": Number(backup.value) || 0,
      "system.physical.wounds": Number(backup.wounds) || 0,
      "system.pools.vigor.value": Number(backup.vigor) || 0,
      "system.pools.insight.value": Number(backup.insight) || 0,
      "system.pools.moxie.value": Number(backup.moxie) || 0,
      "system.pools.flex.value": (Number(backup.bodyFlexValue) || 0) + egoFlex,
      "flags.eclipsephase.jamHealthBackup": new foundry.data.operators.ForcedDeletion()
    });
  }
  // The wounds are the body's own from before, not new ones to check for.
  await actor.update(update, { eclipsephase: { woundCheck: false } });
}

/**
 * Ends every jam of the retired kind, on world actors and the unlinked tokens' copies alike.
 * @returns {Promise<void>}
 */
export async function migrationPre30Jam() {
  const jamming = actor => !!(actor?.system?.activeJam || actor?.flags?.eclipsephase?.jamHealthBackup);
  const actors = game.actors.filter(jamming);
  for (const scene of game.scenes?.contents ?? []) {
    for (const token of scene.tokens?.contents ?? scene.tokens ?? []) {
      if (!token.actorLink && jamming(token.actor)) actors.push(token.actor);
    }
  }
  await runOverDocuments(actors, endRetiredJam, "Migration 3.0", true);
  await game.settings.set("eclipsephase", "migrationVersion", JAM_MIGRATION);
}

// A world stamped with it has the sights and senses of its items from the compendiums.
export const SENSES_MIGRATION = "2.9.0.4";

// The compendiums whose entries say which sights and senses an item gives or hides from.
const _ep30_SENSE_PACKS = ["eclipsephase.ware", "eclipsephase.gear", "eclipsephase.psi-sleights"];

// What the changes that give a sight or sense, or hide from one, write to.
const _ep30_SENSE_KEYS = ["system.additionalSystems.senses.", "system.additionalSystems.hiddenFrom."];

// The portable sensor of no kind that left the compendium, and the sensors of one kind in its place.
const _ep30_OLD_SENSOR = Object.freeze({ id: "IiA1uIjBE2oL0p02", name: "Portable Sensor", type: "gear" });
export const PORTABLE_SENSORS = Object.freeze({
  lowLight: "dA45rUIVGsGW88J3", infrared: "0YN4UrxM9J1bGJM8", lidar: "hF6zmlOZLcRmSA79", tRay: "JjWzNzdA626yEzRH",
  xRay: "CgWIEJLVjtQpT3Y9", radar: "KB1iUIl6OzsB2orT", sonar: "9HCuajCL3MEmFdEZ"
});

/**
 * Whether an effect gives or hides from a sight or sense.
 * @param {Object} effect - The effect, or its data
 * @returns {Boolean} True when the editor keeps it or one of its changes writes a sight, a sense or a hiding
 */
function _ep30_sightEffect(effect) {
  if (effect?.flags?.eclipsephase?.visualModifier) return true;
  return Array.from(effect?.system?.changes ?? effect?.changes ?? []).some(change => _ep30_SENSE_KEYS.some(key => change.key?.startsWith(key)));
}

/**
 * The compendium entry an item was made from.
 * @param {Item} item - The item
 * @returns {String} The entry's id, empty when the item names none
 */
function _ep30_sourceId(item) {
  return String(item?._stats?.compendiumSource ?? item?._source?._stats?.compendiumSource ?? "").split(".").pop();
}

/**
 * An effect's data without its id, to make a new effect from.
 * @param {Object} effect - The effect, or its data
 * @returns {Object} The data
 */
function _ep30_effectData(effect) {
  const data = typeof effect.toObject === "function" ? effect.toObject() : foundry.utils.deepClone(effect);
  delete data._id;
  return data;
}

/**
 * Reads which sights and senses the system compendiums' entries give or hide from.
 * @returns {Promise<{byId: Map<String, Object>, byName: Map<String, Object>}>} Per entry its sight effects and, for a sleight, its target rule: by the entry's id and by type and name
 */
async function _ep30_senseCatalogue() {
  const catalogue = { byId: new Map(), byName: new Map() };
  for (const id of _ep30_SENSE_PACKS) {
    const pack = game.packs.get(id);
    if (!pack) continue;
    for (const item of await pack.getDocuments()) {
      const effects = Array.from(item.effects ?? []).filter(_ep30_sightEffect).map(_ep30_effectData);
      if (!effects.length) continue;
      const entry = { effects, targetRule: item._source?.system?.targetRule ?? null };
      catalogue.byId.set(item.id, entry);
      catalogue.byName.set(`${item.type}:${item.name}`, entry);
    }
  }
  return catalogue;
}

/**
 * What an item placed before 3.0 lacks of the sights and senses its compendium entry has: found by
 * the entry it was made from, or by its type and exact name. An item with a sight effect of its
 * own keeps it.
 * @param {Item} item - The item
 * @param {{byId: Map<String, Object>, byName: Map<String, Object>}} catalogue - What _ep30_senseCatalogue read
 * @returns {{update: Object|null, effects: Object[]}|null} The item update and the effects to create, null when it lacks nothing
 */
export function _ep30_senseUpdate(item, catalogue) {
  if (Array.from(item.effects ?? []).some(_ep30_sightEffect)) return null;
  const entry = catalogue.byId.get(_ep30_sourceId(item)) ?? catalogue.byName.get(`${item.type}:${item.name}`);
  if (!entry) return null;
  const rule = item._source?.system?.targetRule ?? item.system?.targetRule ?? "any";
  const update = entry.targetRule && rule === "any" ? { "system.targetRule": entry.targetRule } : null;
  return { update, effects: entry.effects.map(data => foundry.utils.deepClone(data)) };
}

/**
 * Whether an item is a portable sensor of no kind: made from the entry that left the compendium or
 * of its exact name, and without a sight of its own.
 * @param {Item} item - The item
 * @returns {Boolean} True when it is
 */
export function _ep30_oldSensor(item) {
  if (item?.type !== _ep30_OLD_SENSOR.type || Array.from(item.effects ?? []).some(_ep30_sightEffect)) return false;
  return _ep30_sourceId(item) === _ep30_OLD_SENSOR.id || item.name === _ep30_OLD_SENSOR.name;
}

/**
 * Tells whoever plays an actor, or the GMs where nobody does, that it carries portable sensors of
 * no kind, with a button to give each its kind.
 * @param {Actor} actor - The actor
 * @param {Number} count - How many such sensors it carries
 * @returns {Promise<void>}
 */
async function _ep30_sensorNotice(actor, count) {
  const players = game.users.filter(user => !user.isGM && actor.testUserPermission(user, "OWNER"));
  const readers = players.length ? players : game.users.filter(user => user.isGM);
  const text = game.i18n.format("ep2e.item.visual.sensors.notice", { actor: Handlebars.escapeExpression(actor.name), count });
  const button = `<button type="button" class="chatButton assignSensors ep-chat-primary" data-actor-uuid="${actor.uuid}">${game.i18n.localize("ep2e.item.visual.sensors.button")}</button>`;
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    whisper: readers.map(user => user.id),
    content: `<p>${text}</p><div class="chatControls ep-chat-stack">${button}</div>`
  });
}

/**
 * Asks which kind each of an actor's portable sensors of no kind is, and makes each one chosen the
 * compendium's sensor of that kind: its name, its description and its sight. One left without a
 * kind stays as it is.
 * @param {String} actorUuid - The actor
 * @returns {Promise<void>}
 */
export async function assignPortableSensors(actorUuid) {
  const actor = actorUuid ? await fromUuid(actorUuid) : null;
  if (!actor?.isOwner) return;
  const sensors = actor.items.filter(_ep30_oldSensor);
  if (!sensors.length) {
    ui.notifications.info(game.i18n.format("ep2e.item.visual.sensors.nothingLeft", { actor: actor.name }));
    return;
  }
  const kinds = Object.keys(PORTABLE_SENSORS).map(id => ({ value: id, label: game.i18n.localize(`ep2e.senses.${id}`) }));
  const content = await foundry.applications.handlebars.renderTemplate("systems/eclipsephase/templates/item/assign-sensors-dialog.hbs", {
    actor: actor.name, kinds, sensors: sensors.map(item => ({ id: item.id, name: item.name }))
  });
  const chosen = await foundry.applications.api.DialogV2.wait({
    window: { title: game.i18n.localize("ep2e.item.visual.sensors.title") },
    classes: ["ep2e-primary-right"],
    content,
    buttons: [
      {
        action: "assign",
        label: game.i18n.localize("ep2e.item.visual.sensors.assign"),
        default: true,
        callback: (event, button) => Array.from(button.form.querySelectorAll("select[data-item-id]"), select => [select.dataset.itemId, select.value]).filter(([, kind]) => kind)
      },
      { action: "cancel", label: game.i18n.localize("ep2e.roll.dialog.button.cancel"), callback: () => null }
    ],
    position: { width: 420 },
    modal: true,
    rejectClose: false
  });
  const pack = game.packs.get("eclipsephase.gear");
  for (const [itemId, kind] of chosen ?? []) {
    const item = actor.items.get(itemId);
    const entry = await pack?.getDocument(PORTABLE_SENSORS[kind]);
    if (!item || !entry) continue;
    await item.update({ name: entry.name, "system.description": entry.system.description, "_stats.compendiumSource": entry.uuid });
    await item.createEmbeddedDocuments("ActiveEffect", Array.from(entry.effects).filter(_ep30_sightEffect).map(_ep30_effectData));
  }
}

/**
 * The items an actor holds itself: an unlinked token's actor holds only those its own token
 * changed or added, the others are its world actor's.
 * @param {Actor} actor - A world actor or an unlinked token's
 * @returns {Item[]}
 */
export function _ep30_ownItems(actor) {
  const items = Array.from(actor.items);
  const delta = actor.isToken ? actor.token.delta.items : null;
  return delta ? items.filter(item => delta.manages(item.id)) : items;
}

/**
 * The actors and items the 3.0 steps go over.
 * @returns {Promise<{actors: Actor[], items: Item[]}>} Every actor and every unlinked token's; the world's own items, the items those actors hold themselves and those of the world's item compendiums
 */
async function _ep30_actorsAndItems() {
  const actors = [...game.actors];
  for (const scene of game.scenes?.contents ?? []) {
    for (const token of scene.tokens?.contents ?? scene.tokens ?? []) {
      if (!token.actorLink && token.actor) actors.push(token.actor);
    }
  }
  const items = [...game.items, ...actors.flatMap(_ep30_ownItems)];
  for (const pack of game.packs.filter(each => each.metadata?.type === "Item" && each.metadata?.package === "world")) items.push(...await pack.getDocuments());
  return { actors, items };
}

/**
 * Gives the items placed before 3.0 the sights and senses their compendium entries have: the
 * world's own items, every actor's and every unlinked token's, and the world's item compendiums.
 * Whoever carries a portable sensor of no kind is told so in the chat.
 * @returns {Promise<void>}
 */
export async function migrationPre30Senses() {
  const catalogue = await _ep30_senseCatalogue();
  const { actors, items } = await _ep30_actorsAndItems();
  await runOverDocuments(items, async item => {
    const result = _ep30_senseUpdate(item, catalogue);
    if (!result) return;
    if (result.update) await item.update(result.update);
    await item.createEmbeddedDocuments("ActiveEffect", result.effects);
  }, "Migration 3.0", true);
  for (const actor of actors) {
    const count = _ep30_ownItems(actor).filter(_ep30_oldSensor).length;
    if (count) await _ep30_sensorNotice(actor, count);
  }
  await game.settings.set("eclipsephase", "migrationVersion", SENSES_MIGRATION);
}

// A world stamped with it has been asked whether its characters' tokens should see.
export const VISION_MIGRATION = "2.9.0.5";

/**
 * Switches sight on for every character and every deployed drone: on the token each is placed
 * with and on their tokens in all scenes. Every scene with token vision gets the daylight of a new
 * scene.
 * @returns {Promise<void>}
 */
export async function switchOnSight() {
  const sees = actor => actor?.type === "character" || isDrone(actor);
  await runOverDocuments(game.actors.filter(actor => sees(actor) && !actor.prototypeToken?.sight?.enabled),
    actor => actor.update({ "prototypeToken.sight.enabled": true }), "Migration 3.0", true);
  await runOverDocuments(game.scenes?.contents ?? [], async scene => {
    const updates = Array.from(scene.tokens?.contents ?? scene.tokens ?? [])
      .filter(token => sees(token.actor) && !token.sight?.enabled)
      .map(token => ({ _id: token.id, "sight.enabled": true }));
    if (updates.length) await scene.updateEmbeddedDocuments("Token", updates);
    const light = sceneSightChanges(scene);
    if (light) await scene.update(light);
  }, "Migration 3.0", true);
}

/**
 * Closes the 3.0 migration, switching sight on for existing characters where the GM chose so.
 * @param {Boolean} [sight] - Whether to switch sight on
 * @returns {Promise<void>}
 */
export async function migrationPre30Vision(sight = false) {
  if (sight) await switchOnSight();
  await game.settings.set("eclipsephase", "migrationVersion", VISION_MIGRATION);
}

// A world stamped with it has its tacnets as rows of the section Visual Modifier.
export const TACNET_MIGRATION = "2.9.0.6";

/**
 * What turns the effects that joined a tacnet before 3.0 into the tacnet row of the section
 * Visual Modifier. An item's effect that does nothing else becomes the effect the section keeps,
 * or gives its row to the one the item has; any other effect only writes to the new key.
 * @param {Object[]} effects - The effects of an item or actor
 * @param {String} [name] - For an item the name of the effect the section keeps
 * @returns {{updates: Object[], remove: String[]}} The effect updates and the ids of the effects to delete
 */
export function _ep30_tacnetChanges(effects, name = null) {
  const changesOf = effect => Array.from(effect.system?.changes ?? effect.changes ?? [], change => ({ ...change }));
  const idOf = effect => effect.id ?? effect._id;
  const joins = change => change.key === TACNET_KEY;
  const updates = new Map();
  const remove = [];
  let kept = name ? effects.find(effect => effect.flags?.eclipsephase?.visualModifier) : null;
  let rows = kept ? changesOf(kept) : null;
  for (const effect of effects) {
    const changes = changesOf(effect);
    const old = changes.find(change => change.key === OLD_TACNET_KEY);
    if (!old) continue;
    const rest = changes.filter(change => change.key !== OLD_TACNET_KEY);
    const row = { ...old, key: TACNET_KEY };
    if (!name || rest.length || effect === kept) {
      updates.set(idOf(effect), { ...updates.get(idOf(effect)), _id: idOf(effect), "system.changes": rest.some(joins) ? rest : [...rest, row] });
      if (effect === kept) rows = updates.get(idOf(effect))["system.changes"];
      continue;
    }
    if (!kept) {
      kept = effect;
      rows = [row];
      updates.set(idOf(effect), { _id: idOf(effect), name, "system.changes": rows, "flags.eclipsephase.visualModifier": true });
      continue;
    }
    if (!rows.some(joins)) {
      rows = [...rows, row];
      updates.set(idOf(kept), { ...updates.get(idOf(kept)), _id: idOf(kept), "system.changes": rows });
    }
    remove.push(idOf(effect));
  }
  return { updates: [...updates.values()], remove };
}

/**
 * Turns the tacnets of before 3.0 into rows of the section Visual Modifier: on the world's own
 * items, every actor's and every unlinked token's, the world's item compendiums, and in the
 * effects actors have of their own. Without a dialog or progress bar.
 * @returns {Promise<void>}
 */
export async function migrationPre30Tacnet() {
  const name = game.i18n.localize("ep2e.item.visual.effectName");
  const { actors, items } = await _ep30_actorsAndItems();
  const convert = async (owner, keeps) => {
    const { updates, remove } = _ep30_tacnetChanges(Array.from(owner.effects ?? []), keeps);
    if (updates.length) await owner.updateEmbeddedDocuments("ActiveEffect", updates);
    if (remove.length) await owner.deleteEmbeddedDocuments("ActiveEffect", remove);
  };
  await runOverDocuments(items, item => convert(item, name), "Migration 3.0", true);
  await runOverDocuments(actors, actor => convert(actor, null), "Migration 3.0", true);
  await game.settings.set("eclipsephase", "migrationVersion", TACNET_MIGRATION);
}

// A world stamped with it has Psi Defense and Psi Vulnerability traits that change the defence against psi.
export const PSI_DEFENSE_MIGRATION = "2.9.0.7";

// The change through which the traits Psi Defense and Psi Vulnerability count, and its value per trait.
const _ep30_PSI_DEFENSE_KEY = "system.mods.psiDefenseMod";
const _ep30_PSI_DEFENSE = { "Psi Defense I": 10, "Psi Defense II": 20, "Psi Vulnerability I": -10, "Psi Vulnerability II": -20 };

/**
 * The effect a Psi Defense or Psi Vulnerability trait placed before 3.0 is missing, matched by name.
 * @param {Item} item - The item
 * @returns {Object|null} The effect data, or null when the item needs none
 */
export function _ep30_missingPsiDefense(item) {
  return _ep30_missingTraitEffect(item, _ep30_PSI_DEFENSE_KEY, _ep30_PSI_DEFENSE);
}

/**
 * The effect a trait placed before 3.0 is missing: one change of a value its name decides.
 * @param {Item} item - The item
 * @param {String} key - The change's key
 * @param {Object} values - The change's value per trait name
 * @returns {Object|null} The effect data, or null when the item needs none
 */
function _ep30_missingTraitEffect(item, key, values) {
  return _ep30_missingNamedEffect(item, key, values);
}

/**
 * The effect an item placed before 3.0 is missing: one change of a value its name decides.
 * @param {Item} item - The item
 * @param {String} key - The change's key
 * @param {Object} values - The change's value per item name
 * @param {Object} [options] - type: the item type it holds for; changeType: how the change is applied
 * @returns {Object|null} The effect data, or null when the item needs none
 */
function _ep30_missingNamedEffect(item, key, values, { type = "traits", changeType = "add" } = {}) {
  const value = item.type === type ? values[item.name] : undefined;
  if (value === undefined) return null;
  if (Array.from(item.effects ?? []).some(effect => (effect.changes ?? effect.system?.changes ?? []).some(change => change.key === key))) return null;
  const changes = [{ key, value, priority: null, type: changeType }];
  return { name: item.name, img: "/icons/svg/mystery-man.svg", disabled: false, transfer: true, changes, flags: {}, system: { changes } };
}

/**
 * Gives the Psi Defense and Psi Vulnerability traits placed before 3.0 their effect: the world's own
 * items, every actor's and every unlinked token's, and the world's item compendiums.
 * @returns {Promise<void>}
 */
export async function migrationPre30PsiDefense() {
  const { items } = await _ep30_actorsAndItems();
  await runOverDocuments(items, async item => {
    const effect = _ep30_missingPsiDefense(item);
    if (effect) await item.createEmbeddedDocuments("ActiveEffect", [effect]);
  }, "Migration 3.0", true);
  await game.settings.set("eclipsephase", "migrationVersion", PSI_DEFENSE_MIGRATION);
}

// A world stamped with it has Psi Camouflage traits that make their bearer harder to find with psi.
export const PSI_CAMOUFLAGE_MIGRATION = "2.9.0.8";

// The change through which the trait Psi Camouflage counts, and its value per level.
const _ep30_PSI_CAMOUFLAGE_KEY = "system.mods.psiCamouflageMod";
const _ep30_PSI_CAMOUFLAGE = { "Psi Camouflage I": -10, "Psi Camouflage II": -20 };

/**
 * The effect a Psi Camouflage trait placed before 3.0 is missing, matched by name.
 * @param {Item} item - The item
 * @returns {Object|null} The effect data, or null when the item needs none
 */
export function _ep30_missingPsiCamouflage(item) {
  return _ep30_missingTraitEffect(item, _ep30_PSI_CAMOUFLAGE_KEY, _ep30_PSI_CAMOUFLAGE);
}

/**
 * Gives the Psi Camouflage traits placed before 3.0 their effect: the world's own items, every
 * actor's and every unlinked token's, and the world's item compendiums.
 * @returns {Promise<void>}
 */
export async function migrationPre30PsiCamouflage() {
  const { items } = await _ep30_actorsAndItems();
  await runOverDocuments(items, async item => {
    const effect = _ep30_missingPsiCamouflage(item);
    if (effect) await item.createEmbeddedDocuments("ActiveEffect", [effect]);
  }, "Migration 3.0", true);
  await game.settings.set("eclipsephase", "migrationVersion", PSI_CAMOUFLAGE_MIGRATION);
}

// A world stamped with it has a Psi-Kick that lets someone without Psi default the Psi skill.
export const PSI_KICK_MIGRATION = "2.9.0.9";

// The change through which the drug Psi-Kick counts, and how often it lets WIL count.
const _ep30_PSI_DEFAULT_KEY = "system.mods.psiDefaultMod";
const _ep30_PSI_DEFAULT = { "Psi-Kick": 2 };

/**
 * The effect a Psi-Kick placed before 3.0 is missing, matched by name.
 * @param {Item} item - The item
 * @returns {Object|null} The effect data, or null when the item needs none
 */
export function _ep30_missingPsiKick(item) {
  return _ep30_missingNamedEffect(item, _ep30_PSI_DEFAULT_KEY, _ep30_PSI_DEFAULT, { type: "drug", changeType: "override" });
}

/**
 * Gives the Psi-Kick drugs placed before 3.0 their effect: the world's own items, every actor's
 * and every unlinked token's, and the world's item compendiums.
 * @returns {Promise<void>}
 */
export async function migrationPre30PsiKick() {
  const { items } = await _ep30_actorsAndItems();
  await runOverDocuments(items, async item => {
    const effect = _ep30_missingPsiKick(item);
    if (effect) await item.createEmbeddedDocuments("ActiveEffect", [effect]);
  }, "Migration 3.0", true);
  await game.settings.set("eclipsephase", "migrationVersion", PSI_KICK_MIGRATION);
}

// A world stamped with it has epsilon sleights that player characters cannot take.
export const EPSILON_MIGRATION = "2.9.0.10";

// The change through which an item marks itself as not for player characters.
const _ep30_NPC_ONLY_KEY = "flags.eclipsephase.npcOnly";

/**
 * The marker an epsilon sleight placed before 3.0 is missing.
 * @param {Item} item - The item
 * @returns {Object|null} The effect data, or null when the item needs none
 */
export function _ep30_missingNpcOnlyMarker(item) {
  if (item.type !== "aspect" || item.system?.psiType !== "epsilon") return null;
  if (Array.from(item.effects ?? []).some(effect => [...(effect.changes ?? []), ...(effect.system?.changes ?? [])].some(change => change?.key === _ep30_NPC_ONLY_KEY))) return null;
  const changes = [{ key: _ep30_NPC_ONLY_KEY, value: "true", priority: null, type: "override" }];
  return { name: "NPC only", img: "/icons/svg/mystery-man.svg", disabled: true, transfer: true, changes, flags: {}, system: { changes } };
}

/**
 * The duration a Strip Memory placed before 3.0 needs: days instead of sustained (Core p.387).
 * @param {Item} item - The item
 * @returns {Object|null} The item update, or null when the item needs none
 */
export function _ep30_stripMemoryDuration(item) {
  if (item.type !== "aspect" || item.name !== "Strip Memory" || item.system?.psiType !== "epsilon" || item.system?.duration !== "sustained") return null;
  return { "system.duration": "days" };
}

/**
 * Gives the epsilon sleights placed before 3.0 the marker that keeps them from player characters,
 * and Strip Memory its duration: the world's own items, every actor's and every unlinked token's,
 * and the world's item compendiums.
 * @returns {Promise<void>}
 */
export async function migrationPre30Epsilon() {
  const { items } = await _ep30_actorsAndItems();
  await runOverDocuments(items, async item => {
    const marker = _ep30_missingNpcOnlyMarker(item);
    if (marker) await item.createEmbeddedDocuments("ActiveEffect", [marker]);
    const duration = _ep30_stripMemoryDuration(item);
    if (duration) await item.update(duration);
  }, "Migration 3.0", true);
  await game.settings.set("eclipsephase", "migrationVersion", EPSILON_MIGRATION);
}

// A world stamped with it has sleights that carry their optional bonuses and their invisibility.
export const OPTIONAL_BONUS_MIGRATION = "2.9.0.11";

// The optional bonuses the sleights of 3.0 carry, and what else each needs to hand them on.
const _ep30_SLEIGHT_BONUSES = {
  "Mimic": { "system.rollOptions": [{ id: "impersonate", label: "ep2e.psi.option.impersonate", value: 10, appliesTo: ["deceive"] }], "system.repeatPerSuperior": true, "system.affects": "async" },
  "Enhanced Creativity": { "system.rollOptions": [{ id: "creativity", label: "ep2e.psi.option.creativity", value: 10, appliesTo: ["know", "special", "infosec", "interface", "program", "research"] }] },
  "Pattern Recognition": { "system.rollOptions": [{ id: "patterns", label: "ep2e.psi.option.patterns", value: 10, appliesTo: ["infosec", "perceive", "research"] }] }
};

// The sights Negative Refraction hides its target from, as an invisibility cloak does.
const _ep30_HIDDEN_KEY = "system.additionalSystems.hiddenFrom.";
const _ep30_REFRACTED_SIGHTS = ["sight", "infrared", "lidar", "tRay"];

/**
 * The optional bonus a sleight placed before 3.0 is missing.
 * @param {Item} item - The item
 * @returns {Object|null} The item update, or null when the item needs none
 */
export function _ep30_missingSleightBonus(item) {
  const update = item.type === "aspect" ? _ep30_SLEIGHT_BONUSES[item.name] : null;
  if (!update || (item.system?.rollOptions ?? []).length) return null;
  return foundry.utils.deepClone(update);
}

/**
 * The invisibility a Negative Refraction placed before 3.0 is missing.
 * @param {Item} item - The item
 * @returns {Object|null} The effect data, or null when the item needs none
 */
export function _ep30_missingRefraction(item) {
  if (item.type !== "aspect" || item.name !== "Negative Refraction") return null;
  if (Array.from(item.effects ?? []).some(effect => [...(effect.changes ?? []), ...(effect.system?.changes ?? [])].some(change => String(change?.key ?? "").startsWith(_ep30_HIDDEN_KEY)))) return null;
  const changes = _ep30_REFRACTED_SIGHTS.map(sight => ({ key: `${_ep30_HIDDEN_KEY}${sight}`, value: true, priority: null, type: "override" }));
  return { name: "Visual Modifier", img: item.img, disabled: false, transfer: true, changes, flags: { eclipsephase: { visualModifier: true } }, system: { changes } };
}

/**
 * Gives the sleights placed before 3.0 their optional bonuses, and Negative Refraction its
 * invisibility: the world's own items, every actor's and every unlinked token's, and the world's
 * item compendiums.
 * @returns {Promise<void>}
 */
export async function migrationPre30OptionalBonuses() {
  const { items } = await _ep30_actorsAndItems();
  await runOverDocuments(items, async item => {
    const bonus = _ep30_missingSleightBonus(item);
    if (bonus) await item.update(bonus);
    const refraction = _ep30_missingRefraction(item);
    if (refraction) await item.createEmbeddedDocuments("ActiveEffect", [refraction]);
  }, "Migration 3.0", true);
  await game.settings.set("eclipsephase", "migrationVersion", OPTIONAL_BONUS_MIGRATION);
}

export const QUERY_MIGRATION = "2.9.0.12";

// The question Sense Infection asks since 3.0: an async of any level, or an exsurgent.
const _ep30_SENSE_INFECTION = {
  "system.landingRule": "query",
  "system.query": { recipient: "async", rows: [{ kind: "strainFamily", name: "psi", tier: 1 }, { kind: "trait", name: "Exsurgent", tier: 1 }] }
};

/**
 * The question a Sense Infection placed before 3.0 is missing.
 * @param {Item} item - The item
 * @returns {Object|null} The item update, or null when the item needs none
 */
export function _ep30_missingQuery(item) {
  if (item.type !== "aspect" || item.name !== "Sense Infection") return null;
  if (item.system?.landingRule && item.system.landingRule !== "none") return null;
  return foundry.utils.deepClone(_ep30_SENSE_INFECTION);
}

/**
 * Gives every Sense Infection placed before 3.0 its question: the world's own items, every
 * actor's and every unlinked token's, and the world's item compendiums.
 * @returns {Promise<void>}
 */
export async function migrationPre30Query() {
  const { items } = await _ep30_actorsAndItems();
  await runOverDocuments(items, async item => {
    const query = _ep30_missingQuery(item);
    if (query) await item.update(query);
  }, "Migration 3.0", true);
  await game.settings.set("eclipsephase", "migrationVersion", QUERY_MIGRATION);
}

export const SLEIGHT_OVER_TIME_MIGRATION = "2.9.0.13";

// The damage over time two sleights deal since 3.0 (Core p.386).
const _ep30_SLEIGHT_OVER_TIME = {
  Pyrokinesis: { damage: { d10: 1, d6: null, bonus: null }, interval: "turn", pain: true, halvedBy: "Thermogenic Protection" },
  Cryokinesis: { damage: { d10: 4, d6: null, bonus: null }, interval: "minute", pain: false, halvedBy: "Cryogenic Protection" }
};

/**
 * The damage over time a Pyrokinesis or Cryokinesis placed before 3.0 is missing.
 * @param {Item} item - The item
 * @returns {Object|null} The item update, or null when the item needs none
 */
export function _ep30_missingSleightOverTime(item) {
  const overTime = item.type === "aspect" ? _ep30_SLEIGHT_OVER_TIME[item.name] : null;
  if (!overTime) return null;
  const set = item.system?.overTime?.damage ?? {};
  if (Number(set.d10) || Number(set.d6) || Number(set.bonus)) return null;
  return { "system.overTime": foundry.utils.deepClone(overTime) };
}

/**
 * Gives every Pyrokinesis and Cryokinesis placed before 3.0 its damage over time: the world's own
 * items, every actor's and every unlinked token's, and the world's item compendiums.
 * @returns {Promise<void>}
 */
export async function migrationPre30SleightOverTime() {
  const { items } = await _ep30_actorsAndItems();
  await runOverDocuments(items, async item => {
    const overTime = _ep30_missingSleightOverTime(item);
    if (overTime) await item.update(overTime);
  }, "Migration 3.0", true);
  await game.settings.set("eclipsephase", "migrationVersion", SLEIGHT_OVER_TIME_MIGRATION);
}

export const FIELD_MIGRATION = "2.9.0.14";

// The sleights that work as a field around the async since 3.0, and whether those inside resist.
const _ep30_FIELDS = {
  "Static": { unresisted: true, affects: "both" },
  "Basilisk Aura": { unresisted: false },
  "Anti-Electronics Field": { unresisted: true },
  "Diffusion": { unresisted: true },
  "Kinetic Friction": { unresisted: true }
};

// The change through which Static impedes ranged sleights, and by how much.
const _ep30_PSI_RANGED_KEY = "system.mods.psiRangedMod";
const _ep30_PSI_RANGED = { "Static": -30 };

/**
 * The field a sleight placed before 3.0 is missing.
 * @param {Item} item - The item
 * @returns {Object|null} The item update, or null when the item needs none
 */
export function _ep30_missingField(item) {
  const field = item.type === "aspect" ? _ep30_FIELDS[item.name] : null;
  if (!field || item.system?.field?.active === true) return null;
  return { "system.field": { active: true, radius: 10, unresisted: field.unresisted }, ...(field.affects ? { "system.affects": field.affects } : {}) };
}

/**
 * The effect a Static placed before 3.0 is missing.
 * @param {Item} item - The item
 * @returns {Object|null} The effect data, or null when the item needs none
 */
export function _ep30_missingStaticEffect(item) {
  return _ep30_missingNamedEffect(item, _ep30_PSI_RANGED_KEY, _ep30_PSI_RANGED, { type: "aspect" });
}

/**
 * Gives the field sleights placed before 3.0 their field, and Static its effect: the world's own
 * items, every actor's and every unlinked token's, and the world's item compendiums.
 * @returns {Promise<void>}
 */
export async function migrationPre30Fields() {
  const { items } = await _ep30_actorsAndItems();
  await runOverDocuments(items, async item => {
    const field = _ep30_missingField(item);
    if (field) await item.update(field);
    const effect = _ep30_missingStaticEffect(item);
    if (effect) await item.createEmbeddedDocuments("ActiveEffect", [effect]);
  }, "Migration 3.0", true);
  await game.settings.set("eclipsephase", "migrationVersion", FIELD_MIGRATION);
}

export const LENT_SKILL_MIGRATION = "2.9.0.15";

/**
 * The special effect an Implant Skill placed before 3.0 is missing.
 * @param {Item} item - The item
 * @returns {Object|null} The item update, or null when the item needs none
 */
export function _ep30_missingLentSkill(item) {
  if (item.type !== "aspect" || item.name !== "Implant Skill") return null;
  if (item.system?.landingRule && item.system.landingRule !== "none") return null;
  return { "system.landingRule": "lendSkill" };
}

/**
 * Lets every Implant Skill placed before 3.0 lend a skill: the world's own items, every actor's and
 * every unlinked token's, and the world's item compendiums.
 * @returns {Promise<void>}
 */
export async function migrationPre30LentSkill() {
  const { items } = await _ep30_actorsAndItems();
  await runOverDocuments(items, async item => {
    const lent = _ep30_missingLentSkill(item);
    if (lent) await item.update(lent);
  }, "Migration 3.0", true);
  await game.settings.set("eclipsephase", "migrationVersion", LENT_SKILL_MIGRATION);
}

export const DISORDER_MIGRATION = "2.9.0.16";

const _ep30_DISORDERS = ["Alien Behavior Disorder", "Anxiety", "Atavism", "Attention Deficit Hyperactivity Disorder (ADHD)", "Autophagy", "Bipolar Disorder", "Body Dysmorphia", "Conversion Disorder", "Cosmic Anxiety Disorder", "Depression", "Disassociative Personality Disorder", "Fugue", "Impulse Control Disorder", "Insomnia", "Narcissistic Personality Disorder", "Paramnesia", "Paranoia", "Phobia", "Post Traumatic Stress Disorder (PTSD)", "Reiterative Schizophrenia"];
const _ep30_DISORDER_RULES = { "Infectious Mind": "lendDisorder", "Tranquility": "calmDisorder" };

/**
 * What an item placed before 3.0 is missing about mental disorders: the mark on a trait that bears
 * a disorder's name, alone or followed by what it is about, and the special effect of the two
 * sleights about disorders.
 * @param {Item} item - The item
 * @returns {Object|null} The item update, or null when the item needs none
 */
export function _ep30_missingDisorder(item) {
  const name = String(item.name ?? "").trim();
  if (item.type === "traits") {
    if (item.system?.disorder === true) return null;
    const named = _ep30_DISORDERS.some(disorder => name === disorder || (name.startsWith(disorder) && /^[\s:(\[-]/.test(name.slice(disorder.length))));
    return named ? { "system.disorder": true } : null;
  }
  const rule = item.type === "aspect" ? _ep30_DISORDER_RULES[name] : null;
  if (!rule || (item.system?.landingRule && item.system.landingRule !== "none")) return null;
  return { "system.landingRule": rule };
}

/**
 * Marks the mental disorders among the traits placed before 3.0 and gives Infectious Mind and
 * Tranquility their special effect: the world's own items, every actor's and every unlinked
 * token's, and the world's item compendiums.
 * @returns {Promise<void>}
 */
export async function migrationPre30Disorders() {
  const { items } = await _ep30_actorsAndItems();
  await runOverDocuments(items, async item => {
    const disorder = _ep30_missingDisorder(item);
    if (disorder) await item.update(disorder);
  }, "Migration 3.0", true);
  await game.settings.set("eclipsephase", "migrationVersion", DISORDER_MIGRATION);
}

export const CONTROL_MIGRATION = "2.9.0.17";

/**
 * The special effect an Animal Control placed before 3.0 is missing.
 * @param {Item} item - The item
 * @returns {Object|null} The item update, or null when the item needs none
 */
export function _ep30_missingControl(item) {
  if (item.type !== "aspect" || item.name !== "Animal Control") return null;
  if (item.system?.landingRule && item.system.landingRule !== "none") return null;
  return { "system.landingRule": "control" };
}

/**
 * Lets every Animal Control placed before 3.0 give control over its target: the world's own items,
 * every actor's and every unlinked token's, and the world's item compendiums.
 * @returns {Promise<void>}
 */
export async function migrationPre30Control() {
  const { items } = await _ep30_actorsAndItems();
  await runOverDocuments(items, async item => {
    const control = _ep30_missingControl(item);
    if (control) await item.update(control);
  }, "Migration 3.0", true);
  await game.settings.set("eclipsephase", "migrationVersion", CONTROL_MIGRATION);
}

export const MESH_INSERTS_MIGRATION = "2.9.0.18";

/**
 * The marker effect Mesh Inserts placed before 3.0 are missing.
 * @param {Item} item - The item
 * @returns {Object|null} The effect's data, or null when the item needs none
 */
export function _ep30_missingMeshMarker(item) {
  if (item.type !== "ware" || item.name !== "Mesh Inserts") return null;
  if (Array.from(item.effects ?? []).some(effect => Array.from(effect.changes ?? effect.system?.changes ?? []).some(change => change.key === MESH_INSERTS_MARKER))) return null;
  const changes = [{ key: MESH_INSERTS_MARKER, value: "true", priority: null, type: "override" }];
  return { name: item.name, img: "/icons/svg/mystery-man.svg", disabled: true, transfer: true, changes, flags: {}, system: { changes } };
}

/**
 * Marks the Mesh Inserts placed before 3.0, so a deployed body that has them sends its owner what
 * it sees: the world's own items, every actor's and every unlinked token's, and the world's item
 * compendiums.
 * @returns {Promise<void>}
 */
export async function migrationPre30MeshInserts() {
  const { items } = await _ep30_actorsAndItems();
  await runOverDocuments(items, async item => {
    const marker = _ep30_missingMeshMarker(item);
    if (marker) await item.createEmbeddedDocuments("ActiveEffect", [marker]);
  }, "Migration 3.0", true);
  await game.settings.set("eclipsephase", "migrationVersion", MESH_INSERTS_MIGRATION);
}

// A world stamped with it has Bad Luck traits that rule out the flip-flop.
export const BAD_LUCK_MIGRATION = "2.9.0.19";

// The change through which the trait Bad Luck counts.
const _ep30_NO_FLIP_FLOP_KEY = "system.additionalSystems.noFlipFlop";

/**
 * The effect a Bad Luck trait placed before 3.0 is missing, matched by name.
 * @param {Item} item - The item
 * @returns {Object|null} The effect data, or null when the item needs none
 */
export function _ep30_missingBadLuck(item) {
  return _ep30_missingNamedEffect(item, _ep30_NO_FLIP_FLOP_KEY, { "Bad Luck": true }, { changeType: "override" });
}

/**
 * Gives the Bad Luck traits placed before 3.0 their effect: the world's own items, every actor's
 * and every unlinked token's, and the world's item compendiums.
 * @returns {Promise<void>}
 */
export async function migrationPre30BadLuck() {
  const { items } = await _ep30_actorsAndItems();
  await runOverDocuments(items, async item => {
    const effect = _ep30_missingBadLuck(item);
    if (effect) await item.createEmbeddedDocuments("ActiveEffect", [effect]);
  }, "Migration 3.0", true);
  await game.settings.set("eclipsephase", "migrationVersion", BAD_LUCK_MIGRATION);
}

/**
 * Gives every TacNet its effect, without a dialog or progress bar.
 * @returns {Promise<void>}
 */
export async function migrationPre29() {
  await forEachItem(async item => {
    const effects = _ep29_tacnetEffects(item);
    if (effects.length) await item.createEmbeddedDocuments("ActiveEffect", effects);
  }, { filter: item => item.type === "gear", includeCompendiums: true, silent: true });
  await game.settings.set("eclipsephase", "migrationVersion", "2.9");
}

// Recovers the pre-1.5 legacy body type for an actor's active morph, or null if none can be found.
function _ep200_resolveLegacyMorphType(actor) {
  const VALID_MORPH_TYPES = new Set(["bio", "synth", "info"]);
  const bodies = actor.system?.bodies;
  let legacyType = null;

  if (actor.type === "npc" || actor.type === "goon") {
    legacyType = actor.system?.bodyType?.value ?? bodies?.morph1?.type ?? null;
  } else if (actor.type === "character") {
    const activeKey = bodies?.activeMorph;
    legacyType = activeKey ? (bodies?.[activeKey]?.type ?? null) : null;
  }

  return VALID_MORPH_TYPES.has(legacyType) ? legacyType : null;
}

// Replaces already-placed Aversion trait Items' effects with the corrected per-bodyType version.
async function _ep200_fixCollidingAversionTraits(actor, latestUpdate) {
  const STALE_KEY = "system.additionalSystems.sleeving.aversion.type";
  const STALE_VALUE_KEY = "system.additionalSystems.sleeving.aversion.value";
  const staleTraits = actor.items.filter(i =>
    i.type === "traits" &&
    i.effects?.some(e => e.changes?.some(c => c.key === STALE_KEY))
  );

  for (const trait of staleTraits) {
    const staleEffect = trait.effects.find(e => e.changes?.some(c => c.key === STALE_KEY));
    if (!staleEffect) continue;

    const bodyType = staleEffect.changes.find(c => c.key === STALE_KEY)?.value;
    const malus = staleEffect.changes.find(c => c.key === STALE_VALUE_KEY)?.value;
    if (!bodyType || malus === undefined) continue;

    const newChanges = [
      { key: `system.additionalSystems.sleeving.aversions.${bodyType}`, value: malus, priority: null, type: "add" }
    ];

    const newEffectData = {
      name: staleEffect.name,
      icon: staleEffect.icon,
      origin: staleEffect.origin,
      disabled: staleEffect.disabled,
      transfer: staleEffect.transfer,
      changes: newChanges,
      system: { changes: newChanges }
    };

    await trait.deleteEmbeddedDocuments("ActiveEffect", [staleEffect.id]);
    await trait.createEmbeddedDocuments("ActiveEffect", [newEffectData]);

    console.log(`[EP Migration ${latestUpdate}] ${actor.name}: fixed colliding Aversion effect on "${trait.name}" -> sleeving.aversions.${bodyType} = ${malus}`);
  }
}

// Binds pre-2.0 unbound Armor items to the character Stash, or to the actor's Morph for NPCs/Goons.
async function _ep200_migrateArmorToBoundBodies(actor, latestUpdate) {
  const unboundArmor = actor.items.filter(i => i.type === "armor" && !i.system.boundTo);
  if (unboundArmor.length === 0) return;

  let bucketKey;
  let targetName;
  if (actor.type === "character") {
    bucketKey = "stash";
  } else {
    const anyMorph = actor.items.find(i => i.type === "morph");
    if (!anyMorph) {
      console.warn(`[EP Migration ${latestUpdate}] ${actor.name}: has ${unboundArmor.length} unbound Armor item(s) but no Morph body to bind them to - skipped, please check manually`);
      return;
    }
    bucketKey = "activeMorph";
    targetName = anyMorph.name;
  }

  await actor.updateEmbeddedDocuments("Item", unboundArmor.map(a => ({ _id: a.id, "system.boundTo": bucketKey })));
  console.log(`[EP Migration ${latestUpdate}] ${actor.name}: bound ${unboundArmor.length} Armor item(s) to "${actor.type === "character" ? "Stash" : targetName}"`);

  const playerOwners = game.users.filter(u => !u.isGM && actor.testUserPermission(u, "OWNER"));
  if (playerOwners.length === 0) return;

  if (actor.type === "character") {
    for (const user of playerOwners) {
      const pending = user.getFlag("eclipsephase", "pendingArmorStashNotices") ?? [];
      pending.push({ actorName: actor.name, count: unboundArmor.length });
      await user.setFlag("eclipsephase", "pendingArmorStashNotices", pending);
    }
    return;
  }

  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    whisper: playerOwners.map(u => u.id),
    content: game.i18n.format("ep2e.migration.armorBoundNotice", { count: unboundArmor.length, body: targetName })
  });
}

export function epCreateProgressDialog(title = "Migration") {
  const state = { cancelled: false };

  const content = `
    <div style="display:flex; flex-direction:column; gap:8px;">
      <div class="ep-mig-label">Starting…</div>
      <progress class="ep-mig-progress" value="0" max="100" style="width:100%; height:18px;"></progress>
      <div class="ep-mig-sub" style="opacity:.8; font-size:12px;"></div>
    </div>
  `;

  const dlg = new foundry.applications.api.DialogV2({
    window: { title },
    content,
    buttons: [
      {
        action: "cancel",
        label: "Cancel",
        callback: () => {
          state.cancelled = true;
          return false;
        }
      }
    ],
    position: { width: 420 },
    close: () => {}
  });

  dlg.render({ force: true });

  const getEl = () => dlg.element;

  const set = (pct, label = "", sub = "") => {
    const el = getEl();
    if (!el) return;

    el.querySelector(".ep-mig-progress")?.setAttribute("value", String(pct));

    const lab = el.querySelector(".ep-mig-label");
    if (lab) lab.textContent = label || `${pct}%`;

    const s = el.querySelector(".ep-mig-sub");
    if (s) s.textContent = sub;
  };

  const done = (label = "Done") => {
    set(100, label, "");
    setTimeout(() => dlg.close(), 600);
  };

  const fail = (label = "Cancelled") => {
    set(100, label, "");
    setTimeout(() => dlg.close(), 300);
  };

  return { dlg, set, done, fail, state };
}
/**
 * Runs fn once per document, showing a cancellable progress dialog and isolating each document's
 * own error so one broken document does not stop the rest. Shared by forEachActor and forEachItem.
 * @param {Array} documents - The documents to process
 * @param {Function} fn - async (document) => void, run once per document
 * @param {String} label - The progress dialog's title
 * @param {Boolean} [silent] - Whether to show no progress dialog
 * @returns {Promise<{completed: Number, total: Number, cancelled: Boolean, errors: Array}>}
 */
async function runOverDocuments(documents, fn, label, silent = false) {
  const total = documents.length;
  const uiBar = total && !silent ? epCreateProgressDialog(label) : null;
  const errors = [];
  let completed = 0;

  for (const document of documents) {
    if (uiBar?.state.cancelled) {
      uiBar.fail(`Cancelled (${completed}/${total})`);
      return { completed, total, cancelled: true, errors };
    }

    uiBar?.set(Math.floor((completed / total) * 100), document.name ?? "", `${completed + 1}/${total}`);

    try {
      await fn(document);
    } catch (error) {
      console.error(`[EP Migration] ${document.name ?? document.id}: failed`, error);
      errors.push({ document, error });
    }

    completed++;
    uiBar?.set(Math.floor((completed / total) * 100), document.name ?? "", `${completed}/${total}`);
  }

  uiBar?.done(`Finished (${completed}/${total})`);
  return { completed, total, cancelled: false, errors };
}

/**
 * Runs the steps of one release in order under one progress dialog. A step that throws ends the
 * run, so the world is not stamped past it; a run the GM cancels stops before the next step.
 * @param {Array<{name: String, run: Function}>} steps - What to run: each step's name for the dialog and its async function
 * @param {String} label - The progress dialog's title
 * @returns {Promise<Boolean>} Whether every step ran
 */
export async function runMigrationSteps(steps, label) {
  const total = steps.length;
  const uiBar = epCreateProgressDialog(label);
  let completed = 0;
  try {
    for (const step of steps) {
      if (uiBar.state.cancelled) {
        uiBar.fail(`Cancelled (${completed}/${total})`);
        return false;
      }
      uiBar.set(Math.floor((completed / total) * 100), step.name, `${completed + 1}/${total}`);
      await step.run();
      completed++;
    }
  } catch (error) {
    uiBar.fail(`Failed (${completed}/${total})`);
    throw error;
  }
  uiBar.done(`Finished (${completed}/${total})`);
  return true;
}

/**
 * Runs fn once for every actor in the world, so a module can migrate its own data the same way
 * the system's own migrations do.
 * @param {Function} fn - async (actor) => void, run once per actor
 * @param {Object} [options] - label for the progress dialog; filter(actor) => boolean to narrow the set
 * @returns {Promise<{completed: Number, total: Number, cancelled: Boolean, errors: Array}>}
 */
export async function forEachActor(fn, { label = "Migration", filter } = {}) {
  const actors = game.actors.filter(actor => typeof filter !== "function" || filter(actor));
  return runOverDocuments(actors, fn, label);
}

/**
 * Runs fn once for every item in the world: unembedded world items, every actor's embedded items,
 * and optionally items inside world item compendiums.
 * @param {Function} fn - async (item) => void, run once per item
 * @param {Object} [options] - label; filter(item) => boolean; includeCompendiums to also cover world item packs
 * @returns {Promise<{completed: Number, total: Number, cancelled: Boolean, errors: Array}>}
 */
export async function forEachItem(fn, { label = "Migration", filter, includeCompendiums = false, silent = false } = {}) {
  const items = [];
  const passes = item => typeof filter !== "function" || filter(item);

  for (const item of game.items) if (passes(item)) items.push(item);
  for (const actor of game.actors) for (const item of actor.items) if (passes(item)) items.push(item);

  if (includeCompendiums) {
    const worldItemPacks = game.packs.filter(pack => pack.metadata?.type === "Item" && pack.metadata?.package === "world");
    for (const pack of worldItemPacks) {
      for (const item of await pack.getDocuments()) if (passes(item)) items.push(item);
    }
  }

  return runOverDocuments(items, fn, label, silent);
}

/**
 * Whispers a localized notice to an actor's non-GM owners, the pattern the migration self-whisper
 * notices use (e.g. the armor stash notice). Does nothing when the actor has no such owner.
 * @param {Actor} actor - The actor the notice is about
 * @param {String} key - A localization key, formatted with data
 * @param {Object} [data] - Values interpolated into the localized string
 * @returns {Promise<Boolean>} Whether a message was posted
 */
export async function postNotice(actor, key, data = {}) {
  const playerOwners = game.users.filter(user => !user.isGM && actor.testUserPermission(user, "OWNER"));
  if (playerOwners.length === 0) return false;

  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    whisper: playerOwners.map(user => user.id),
    content: game.i18n.format(key, data)
  });
  return true;
}
