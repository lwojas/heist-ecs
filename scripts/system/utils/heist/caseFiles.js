import { policeConfig } from "../../../data/heist/Police.js";
import { spawn, now, entityManager } from "./world.js";

// Case files are CaseFileComponent entities. These helpers file them and answer the question
// police ask when they see someone: is there a photo of this person on file?

const cfg = policeConfig.caseFile;

export const allCaseFiles = () => entityManager().world.filter((e) => e.hasComponent("CaseFileComponent"));

export function activeCaseFiles(t = now()) {
  return allCaseFiles()
    .map((e) => e.getComponent("CaseFileComponent"))
    .filter((c) => !c.spent && c.expiresAt > t);
}

export const caseFileFor = (actorId, t = now()) => activeCaseFiles(t).find((c) => c.suspectId === actorId) ?? null;

// Files, or refreshes, the case against an actor caught on camera. One file per actor: a second
// piece of footage adds to it and restarts the clock.
export function fileCase({ suspectId, report, tags = [], weaponId = null, vehicleId = null, dangerous = false }) {
  const t = now();
  let c = caseFileFor(suspectId, t);
  if (!c) {
    const id = `case_${allCaseFiles().length}`;
    const entity = spawn(
      "case_file",
      {
        CaseFileComponent: {
          suspectId,
          crimeType: report.crimeType,
          location: report.location,
          establishmentId: report.establishmentId,
          severity: report.severity,
          filedAt: t,
        },
      },
      id,
    );
    c = entity.getComponent("CaseFileComponent");
  }
  for (const tag of tags) if (!c.tags.includes(tag)) c.tags.push(tag);
  c.weaponId ??= weaponId;
  c.vehicleId ??= vehicleId;
  c.dangerous ||= dangerous;
  c.severity = Math.max(c.severity, report.severity);
  c.expiresAt = t + cfg.expireSeconds;
  return c;
}
