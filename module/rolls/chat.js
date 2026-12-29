import { viewItemSheet } from "../common/general-sheet-functions.js";
import { moreInfo, registerCommonHandlers } from "../common/general-sheet-functions.js";
import * as poolFunctions from "./pools.js";
import * as psiFunctions from "./psi.js";
import * as damageFunctions from "./damage.js";
import { requestStrikeCheck, rollRemainingStrikes, resolveRemainingStrikes, acceptStrikeCheck } from "./damage.js";
import * as resleeving from "./resleeving.js";
import { requestDoseClaim, requestWearOffRoll, chooseDoseTarget, requestUseCheck, requestDoseHarm, requestFilterCheck, demandWillpower, showDoseHistory, requestAddictionCheck } from "../common/doses.js";
import { setupFromCard } from "./modifiers.js";
import { failCard, drawFailButtons } from "./cards.js";
export { drawFailButtons };
import { rollDefence, rollIdentify, rollRemainingDefences, yieldDefence, takeCover, spareRemaining, soakRemaining, scatterBlast, detonateArmed, defuseArmed, acceptBlindPerceive, acceptSweep } from "./attacks.js";

/**
 * Hides GM info from players
 * @param {*} html 
 */
export async function GMvision(html){
    
    let GMvision = game.user.isGM
    let GMinfo = html.querySelector(".GMinfo")
    if(!GMvision && GMinfo){
            GMinfo.classList.add("noShow");
    }
    const hidden = GMvision ? ".playerOnlyControl" : ".gmOnlyControl";
    for (const control of html.querySelectorAll(hidden)) control.classList.add("noShow");
}

/**
 * Hides a check card's harm button once the harm was rolled, or once a pool spend turned the
 * check into a pass.
 * @param {ChatMessage} message - The rendered message
 * @param {HTMLElement} html - Its markup
 * @returns {void}
 */
export function doseHarmVision(message, html) {
  if (!message?.getFlag?.("eclipsephase", "doseHarm")?.rolled) return;
  for (const button of html.querySelectorAll("button.doseHarm")) button.closest(".chatControls")?.classList.add("noShow");
}

/**
 * Hides player info from GM
 */
export async function playerVision(html){
    let GMvision = game.user.isGM
    let GMinfo = html.querySelector(".playerInfo")
    
    if(GMvision && GMinfo){
        for (let entry of GMinfo){
            entry.classList.add("noShow");
        }
    }
}

/**
 * Hides what a card offers only to an actor's owners, or only to everyone else, from those it is not
 * for. Cards posted before 3.0.5 name the actor by id instead of uuid.
 * @param {HTMLElement} html - The card's markup
 * @returns {Promise<void>}
 */
export async function ownerVision(html){ 
    for(const button of html.querySelectorAll(".privateChatButton")){
        const actor = game.actors.get(button.getAttribute("data-ownerid"))

        if(actor && !actor.isOwner){
            button.classList.add("noShow")
        }
    }
    for(const control of html.querySelectorAll(".ownerOnlyControl")){
        const actor = fromUuidSync(control.dataset.actorUuid ?? "")
        if(!actor?.isOwner) control.classList.add("noShow")
    }
    for(const control of html.querySelectorAll(".notForOwnerControl")){
        const actor = fromUuidSync(control.dataset.actorUuid ?? "")
        if(actor?.isOwner) control.classList.add("noShow")
    }
    // A row of buttons none of which is for this user leaves no empty space behind.
    for(const controls of html.querySelectorAll(".chatControls")){
        const buttons = Array.from(controls.querySelectorAll("button"))
        if(buttons.length && buttons.every(button => button.classList.contains("noShow"))) controls.classList.add("noShow")
    }
}

export async function addChatListeners(html) {
  html.addEventListener("click", event => {
    const moreInfoIcon = event.target.closest("i.moreInfo");
    if (moreInfoIcon) {
      moreInfo({ currentTarget: moreInfoIcon });
      return;
    }

    const moreInfoDialog = event.target.closest("a.moreInfoDialog");
    if (moreInfoDialog) {
      moreInfo({ currentTarget: moreInfoDialog });
      return;
    }

    const assignSensors = event.target.closest("button.assignSensors");
    if (assignSensors) {
      // Loaded when asked for: the migrations are no part of what a chat card needs otherwise.
      import("../common/migration.js").then(migration => migration.assignPortableSensors(assignSensors.dataset.actorUuid));
      return;
    }

    const usePool = event.target.closest("button.usePool");
    if (usePool) {
      poolFunctions.usePoolFromChat({ currentTarget: usePool });
      return;
    }

    const psiEffect = event.target.closest("button.psiEffect");
    if (psiEffect) {
      psiFunctions.preparePsi({ currentTarget: psiEffect });
      return;
    }

    const weaponDamage = event.target.closest("button.weaponDamage");
    if (weaponDamage) {
      damageFunctions.prepareWeapon({ currentTarget: weaponDamage });
      return;
    }


    const psiTouchUse = event.target.closest("button.psiTouchUse");
    if (psiTouchUse) {
      const message = game.messages.get(psiTouchUse.closest("[data-message-id]")?.dataset.messageId);
      if (message) psiFunctions.useSleightAfterTouch(message);
      return;
    }

    const attackDamage = event.target.closest("button.attackDamage");
    if (attackDamage) {
      const message = game.messages.get(attackDamage.closest("[data-message-id]")?.dataset.messageId);
      if (message) damageFunctions.rollAttackDamage(message);
      return;
    }

    const defenceRoll = event.target.closest("button.defenceRoll");
    if (defenceRoll) {
      const message = game.messages.get(defenceRoll.closest("[data-message-id]")?.dataset.messageId);
      if (message) rollDefence(message, defenceRoll.dataset.targetUuid, defenceRoll.dataset.kind);
      return;
    }

    const acceptResult = event.target.closest("button.acceptResult");
    if (acceptResult) {
      const message = game.messages.get(acceptResult.closest("[data-message-id]")?.dataset.messageId);
      const roll = message?.getFlag("eclipsephase", "roll");
      if (roll?.blindPerceive) acceptBlindPerceive(message);
      else if (roll?.interference) psiFunctions.acceptInterference(message);
      else if (roll?.targetedAttack?.sweep) acceptSweep(message);
      else if (message) acceptStrikeCheck(message);
      return;
    }

    const defenceYield = event.target.closest("button.defenceYield");
    if (defenceYield) {
      const message = game.messages.get(defenceYield.closest("[data-message-id]")?.dataset.messageId);
      if (message) yieldDefence(message, defenceYield.dataset.targetUuid);
      return;
    }

    const defenceIdentify = event.target.closest("button.defenceIdentify");
    if (defenceIdentify) {
      const message = game.messages.get(defenceIdentify.closest("[data-message-id]")?.dataset.messageId);
      if (message) rollIdentify(message, defenceIdentify.dataset.targetUuid);
      return;
    }

    const defenceCover = event.target.closest("button.defenceCover");
    if (defenceCover) {
      const message = game.messages.get(defenceCover.closest("[data-message-id]")?.dataset.messageId);
      if (message) takeCover(message, defenceCover.dataset.targetUuid);
      return;
    }

    const endSustain = event.target.closest("button.endSustain");
    if (endSustain) {
      const message = game.messages.get(endSustain.closest("[data-message-id]")?.dataset.messageId);
      if (message) psiFunctions.endSustainFromCard(message);
      return;
    }

    const failButton = event.target.closest("button.failCard");
    if (failButton) {
      const message = game.messages.get(failButton.closest("[data-message-id]")?.dataset.messageId);
      if (message && game.user.isGM) failCard(message, failButton.dataset.failId);
      return;
    }

    const interferenceCheck = event.target.closest("button.interferenceCheck");
    if (interferenceCheck) {
      const messageId = interferenceCheck.closest("[data-message-id]")?.dataset.messageId;
      if (messageId) psiFunctions.requestInterferenceCheck(messageId);
      return;
    }

    const influenceExtra = event.target.closest("button.influenceExtra");
    if (influenceExtra) {
      const message = game.messages.get(influenceExtra.closest("[data-message-id]")?.dataset.messageId);
      if (message) psiFunctions.chooseCriticalExtra(message, influenceExtra.dataset.extra);
      return;
    }

    const influenceControl = event.target.closest("button.influenceControl");
    if (influenceControl) {
      const message = game.messages.get(influenceControl.closest("[data-message-id]")?.dataset.messageId);
      if (message) psiFunctions.controlInfluence(message, influenceControl.dataset.slot ? Number(influenceControl.dataset.slot) : null);
      return;
    }

    const influenceChoice = event.target.closest("button.influenceChoice");
    if (influenceChoice) {
      const message = game.messages.get(influenceChoice.closest("[data-message-id]")?.dataset.messageId);
      if (message) psiFunctions.chooseInfluence(message, Number(influenceChoice.dataset.slot));
      return;
    }

    const sleightChoice = event.target.closest("button.sleightChoice");
    if (sleightChoice) {
      const message = game.messages.get(sleightChoice.closest("[data-message-id]")?.dataset.messageId);
      if (message) psiFunctions.chooseFromCard(message);
      return;
    }

    const armedDetonate = event.target.closest("button.armedDetonate");
    if (armedDetonate) {
      const message = game.messages.get(armedDetonate.closest("[data-message-id]")?.dataset.messageId);
      if (message) detonateArmed(message);
      return;
    }

    const armedDefuse = event.target.closest("button.armedDefuse");
    if (armedDefuse) {
      const message = game.messages.get(armedDefuse.closest("[data-message-id]")?.dataset.messageId);
      if (message) defuseArmed(message);
      return;
    }

    const effectInfo = event.target.closest("a.ep-effect-info");
    if (effectInfo) {
      viewItemSheet(effectInfo.dataset.uuid);
      return;
    }

    const blastScatter = event.target.closest("button.blastScatter");
    if (blastScatter) {
      const message = game.messages.get(blastScatter.closest("[data-message-id]")?.dataset.messageId);
      if (message) scatterBlast(message);
      return;
    }

    const defenceSoakRest = event.target.closest("button.defenceSoakRest");
    if (defenceSoakRest) {
      const message = game.messages.get(defenceSoakRest.closest("[data-message-id]")?.dataset.messageId);
      if (message) soakRemaining(message);
      return;
    }

    const defenceSpare = event.target.closest("button.defenceSpare");
    if (defenceSpare) {
      const message = game.messages.get(defenceSpare.closest("[data-message-id]")?.dataset.messageId);
      if (message) spareRemaining(message);
      return;
    }

    const defenceRollAll = event.target.closest("button.defenceRollAll");
    if (defenceRollAll) {
      const message = game.messages.get(defenceRollAll.closest("[data-message-id]")?.dataset.messageId);
      if (message) rollRemainingDefences(message);
      return;
    }

    const psiDamage = event.target.closest("button.psiDamage");
    if (psiDamage) {
      damageFunctions.preparePsiDamage({ currentTarget: psiDamage });
      return;
    }

    const modifySwitch = event.target.closest(".ep-modify-option");
    if (modifySwitch) {
      poolFunctions.switchModifyChoice(modifySwitch);
      return;
    }

    const resleeve = event.target.closest("button.resleeve");
    if (resleeve) {
      resleeving.sleevingTest({ currentTarget: resleeve });
      return;
    }

    const resleeveResult = event.target.closest("button.resleeveResult");
    if (resleeveResult) {
      resleeving.result({ currentTarget: resleeveResult });
      return;
    }

    const useDose = event.target.closest("button.useDose");
    if (useDose) {
      const messageId = useDose.closest("[data-message-id]")?.dataset.messageId;
      if (messageId) requestDoseClaim(messageId, { selection: useDose.dataset.selection === "true" });
      return;
    }

    const rollStrikeCheck = event.target.closest("button.rollStrikeCheck");
    if (rollStrikeCheck) {
      const messageId = rollStrikeCheck.closest("[data-message-id]")?.dataset.messageId;
      if (messageId) requestStrikeCheck(messageId, rollStrikeCheck.dataset.checkId ?? null);
      return;
    }

    const rollRemaining = event.target.closest("button.rollRemainingStrikes");
    if (rollRemaining) {
      const message = game.messages.get(rollRemaining.closest("[data-message-id]")?.dataset.messageId);
      if (message && game.user.isGM) rollRemainingStrikes(message);
      return;
    }

    const resolveRemaining = event.target.closest("button.resolveRemainingStrikes");
    if (resolveRemaining) {
      const message = game.messages.get(resolveRemaining.closest("[data-message-id]")?.dataset.messageId);
      if (message && game.user.isGM) resolveRemainingStrikes(message);
      return;
    }

    const rollDoseCheck = event.target.closest("button.rollDoseCheck");
    if (rollDoseCheck) {
      const messageId = rollDoseCheck.closest("[data-message-id]")?.dataset.messageId;
      if (messageId) requestUseCheck(messageId);
      return;
    }

    const willpower = event.target.closest("button.demandWillpower");
    if (willpower) {
      demandWillpower(willpower.dataset.actorUuid, willpower.dataset.drug);
      return;
    }

    const doseHistory = event.target.closest("a.doseHistory");
    if (doseHistory) {
      showDoseHistory(doseHistory.dataset.actorUuid, doseHistory.dataset.drug);
      return;
    }

    const addictionCheck = event.target.closest("button.rollAddictionCheck");
    if (addictionCheck) {
      const messageId = addictionCheck.closest("[data-message-id]")?.dataset.messageId;
      if (messageId) requestAddictionCheck(messageId);
      return;
    }

    const wareSkillSetup = event.target.closest("button.wareSkillSetup");
    if (wareSkillSetup) {
      setupFromCard(wareSkillSetup.dataset.actorUuid, wareSkillSetup.dataset.itemId);
      return;
    }

    const rollFilterCheck = event.target.closest("button.rollFilterCheck");
    if (rollFilterCheck) {
      const messageId = rollFilterCheck.closest("[data-message-id]")?.dataset.messageId;
      if (messageId) requestFilterCheck(messageId);
      return;
    }

    const doseHarm = event.target.closest("button.doseHarm");
    if (doseHarm) {
      const messageId = doseHarm.closest("[data-message-id]")?.dataset.messageId;
      if (messageId) requestDoseHarm(messageId);
      return;
    }

    const rollWearOff = event.target.closest("button.rollWearOff");
    if (rollWearOff) {
      const messageId = rollWearOff.closest("[data-message-id]")?.dataset.messageId;
      if (messageId) requestWearOffRoll(messageId);
      return;
    }

    const pickTarget = event.target.closest("button.pickDoseTarget, button.pickDoseNpc");
    if (pickTarget) {
      const messageId = pickTarget.closest("[data-message-id]")?.dataset.messageId;
      if (messageId) chooseDoseTarget(messageId, pickTarget.classList.contains("pickDoseNpc") ? "npc" : "canvas");
    }
  });

  registerCommonHandlers(html);
}
