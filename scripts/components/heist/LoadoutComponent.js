// What an actor can switch between. Slot 0 is always bare hands. The slot at `active` is the one
// WeaponHolderComponent currently shows; the others keep their own magazine and reserve while stowed.
// Intent and wheel state live here so anyone who is controlled (player or NPC) uses the same data.
export class LoadoutComponent {
  constructor(entity, data = {}) {
    this.entity = entity;
    this.slots = structuredClone(data.slots ?? [{ weaponId: null, mag: 0, reserve: 0 }]);
    this.active = data.active ?? 0;
    this.spare = structuredClone(data.spare ?? {}); // ammo by weapon id for weapons not carried yet; it joins the weapon when it is picked up
    this.wantsSlot = null; // request to switch, honoured by LoadoutSystem
    this.wheelOpen = false; // the HUD draws the wheel while this is set
    this.wheelHover = null; // slot the wheel would select
  }
}
