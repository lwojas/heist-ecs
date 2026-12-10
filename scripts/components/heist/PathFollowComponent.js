export class PathFollowComponent {
  constructor(entity, data = {}) {
    this.entity = entity;
    this.goal = null;
    this.path = [];
    this.index = 0;
    this.repathAt = 0;
    this.arrived = true;
    this.arriveDist = data.arriveDist ?? 14;
    this.run = false;
  }
}
