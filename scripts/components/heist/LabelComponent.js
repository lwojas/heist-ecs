export class LabelComponent {
  constructor(entity, data = {}) {
    this.entity = entity;
    this.text = data.text ?? "";
    this.color = data.color ?? "#cfd6dd";
    this.offsetY = data.offsetY ?? -26;
  }
}
