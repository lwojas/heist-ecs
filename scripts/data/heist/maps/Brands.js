// Names and colours for repeated businesses, so two corner shops are two different
// shops: the same building underneath, different sign, awning and look.
// Each entry overrides the template's facade; they are dealt out in turn (shuffled
// per map) so neighbours rarely match.
export const brands = {
  convenience_store: [
    { sign: "CORNER MART", signColor: "#8ff0b0", awning: "#2d6b4a" },
    { sign: "24/7 EXPRESS", signColor: "#ffe08a", awning: "#6b4a2d", material: "concrete" },
    { sign: "QUICK STOP", signColor: "#ff9a8a", awning: "#7a2d2d", material: "slate" },
    { sign: "DAILY GROCER", signColor: "#a8d8ff", awning: "#2d4a6b", material: "brick" },
    { sign: "NEWS & TOBACCO", signColor: "#e8c8ff", awning: "#4a2d6b", material: "dark" },
  ],
  petrol_station: [
    { sign: "MERCER GAS", signColor: "#ffa24a", awning: "#a63a2c" },
    { sign: "FUEL-UP", signColor: "#8fd8ff", awning: "#2d5a8a", material: "slate" },
    { sign: "NORTHSTAR OIL", signColor: "#a8f0a8", awning: "#2d6b3a", material: "dark" },
  ],
  jewellery_store: [
    { sign: "CARAT & CO", signColor: "#ffe3a3", awning: "#4a3358" },
    { sign: "HALLMARK", signColor: "#d8e8ff", awning: "#2d3a58", material: "dark" },
    { sign: "ORO FINE JEWELLERS", signColor: "#ffd070", awning: "#583a2d", material: "brick" },
  ],
  liquor_store: [
    { sign: "OFF LICENCE", signColor: "#ffb070", awning: "#7a2d2d" },
    { sign: "VINTNERS", signColor: "#e8b0ff", awning: "#4a2d58", material: "brick" },
  ],
  pharmacy: [
    { sign: "PHARMACY", signColor: "#8fe6ff", awning: "#2d5f6b" },
    { sign: "WELLCARE", signColor: "#a8ffc8", awning: "#2d6b4a", material: "slate" },
  ],
  diner: [
    { sign: "BLUE MOON DINER", signColor: "#ffd27a", awning: "#8a3a2d" },
    { sign: "CHEZ MARCEL", signColor: "#ffb0b0", awning: "#6b2d3a", material: "dark" },
    { sign: "NOODLE HOUSE", signColor: "#ffe08a", awning: "#2d6b58", material: "concrete" },
  ],
  clothing_shop: [
    { sign: "THREADS", signColor: "#f2a6d8", awning: "#5a2d5a" },
    { sign: "HABERDASH", signColor: "#d8d8ff", awning: "#2d2d6b", material: "brick" },
  ],
  electronics: [
    { sign: "VOLT ELECTRONICS", signColor: "#9fd8ff", awning: "#2d3a6b" },
    { sign: "BYTE SHOP", signColor: "#a8ffd8", awning: "#2d5a4a", material: "slate" },
  ],
  bank: [{ sign: "CITY SAVINGS", signColor: "#d8e0ea", awning: "#2d4a3a" }, { sign: "FIRST UNION", signColor: "#e8e0c8", awning: "#4a3a2d", material: "slate" }],
  warehouse: [
    { sign: "FREIGHT DEPOT", signColor: "#e2c26a" },
    { sign: "HARBOUR LOGISTICS", signColor: "#8fd8ff", material: "slate" },
    { sign: "ACME SUPPLY", signColor: "#ff9a6a", material: "dark" },
  ],
  workshop: [
    { sign: "KEENE AUTO", signColor: "#ffa24a" },
    { sign: "QUICKFIT", signColor: "#8ff0b0", material: "concrete" },
    { sign: "ALLEN & SONS GARAGE", signColor: "#8fd8ff", material: "slate" },
    { sign: "TYRE BAY", signColor: "#ff9a8a", material: "brick" },
    { sign: "PRECISION ENGINEERING", signColor: "#e8e0a0", material: "dark" },
    { sign: "WELD & FAB", signColor: "#c8a8ff", material: "concrete" },
  ],
  residential: [{ material: "brick" }, { material: "slate" }, { material: "concrete" }, { material: "dark" }],
  terrace: [{ material: "brick" }, { material: "slate" }, { material: "dark" }],
  townhouse: [{ material: "brick" }, { material: "concrete" }, { material: "slate" }],
};
