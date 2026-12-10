export class SearchableComponent {
  constructor(entity, data = {}) {
    this.entity = entity;
    this.table = data.table ?? "dumpster";
    this.name = data.name ?? "CONTAINER";
    this.searched = false;
    this.establishmentId = data.establishmentId ?? null;
  }
}
