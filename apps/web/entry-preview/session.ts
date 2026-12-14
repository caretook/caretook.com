// Local-only device for the native React Router dev server. Never connect to a sync service.
import { SETUP_NUDGES } from "@caretook/data/schema";
import { cacheSessionUser } from "~/lib/auth/session";
import { cacheSettings } from "~/lib/app-shell/me";
import { installTestDatabase } from "~/lib/sync";
import { openTestDatabase, syncDown } from "../test/database";
import { at, flattenFixtures, fx, symptomType, TEST_GROUP, TEST_USER } from "../test/fixtures";

async function startPreview() {
  const user = TEST_USER;
  const db = await openTestDatabase(user.id);
  const ago = (minutes: number) => at(new Date(Date.now() - minutes * 60_000));
  const sam = fx.person();
  await syncDown(
    db,
    flattenFixtures([
      fx.user({ id: user.id, name: user.name }),
      fx.group(),
      fx.recipient(),
      fx.member({ userId: user.id, role: "owner" }),
      sam,
      ...["Cough", "Dizziness", "Fatigue", "Fever", "Headache", "Knee pain", "Nausea"].map((name) =>
        symptomType(name),
      ),
      fx.symptom({ name: "Knee pain", severity: 3, occurredAt: ago(10) }),
      fx.vital({
        readings: [
          { type: "bloodPressure", systolic: 120, diastolic: 80 },
          { type: "heartRate", value: 72 },
        ],
        occurredAt: ago(30),
      }),
      fx.note({
        text: "Took a short walk around the garden after breakfast.",
        occurredAt: ago(45),
        createdBy: sam.id,
      }),
      fx.symptom({ name: "Knee pain", severity: 7, occurredAt: ago(60), createdBy: sam.id }),
      fx.symptom({ name: "Headache", severity: 0, occurredAt: ago(90) }),
      fx.symptom({ name: "Fatigue", severity: null, occurredAt: ago(1500) }),
      fx.vital({ occurredAt: ago(1530) }),
    ]),
  );
  await installTestDatabase(db, { search: true });
  cacheSessionUser(user);
  cacheSettings(user.id, {
    groupSetup: { [TEST_GROUP.id]: { opened: true, retired: [...SETUP_NUDGES] } },
    installTip: "never",
  });
  return { user, db };
}

export const previewSession = startPreview();
