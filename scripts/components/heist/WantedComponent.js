export class WantedComponent {
  constructor(entity, data = {}) {
    this.entity = entity;
    this.heat = 0;
    this.level = 0;
    this.unseenFor = 0;
    this.identified = false; // some officer has positively identified the player
    this.standing = "clear"; // clear | searched | identified | hunted | pursued: what police are doing about this person
    this.lastSeenAt = -999;
    this.lastSeenBy = null;
    this.arrestMeter = 0;
  }
}
