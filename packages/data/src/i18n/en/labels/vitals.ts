export const vital = {
  bloodPressure: "Blood pressure",
  heartRate: "Heart rate",
  temperature: "Temperature",
  spo2: "Oxygen (SpO₂)",
  respiratoryRate: "Breathing rate",
  weight: "Weight",
  bloodGlucose: "Blood sugar",
  bowelMovement: "Bowel movement",
  urineOutput: "Urine output",
  sleep: "Sleep",
} as const;

export const vitalShort = {
  bloodPressure: "BP",
  heartRate: "HR",
  temperature: "Temp",
  spo2: "SpO₂",
  respiratoryRate: "Resp",
  weight: "Weight",
  bloodGlucose: "Glucose",
  bowelMovement: "BM",
  urineOutput: "Urine",
  sleep: "Sleep",
} as const;

export const vitalField = {
  bloodPressure_systolic: "Systolic (top)",
  bloodPressure_diastolic: "Diastolic (bottom)",
  heartRate_value: "Heart rate",
  temperature_value: "Temperature",
  spo2_value: "Oxygen saturation",
  respiratoryRate_value: "Breaths per minute",
  weight_value: "Weight",
  bloodGlucose_value: "Blood sugar",
  bowelMovement_bristol: "Bristol type",
  urineOutput_value: "Amount",
  sleep_value: "Hours slept",
} as const;

export const bristol = {
  "1": "Separate hard lumps",
  "2": "Lumpy, sausage-shaped",
  "3": "Sausage with cracks",
  "4": "Smooth, soft sausage",
  "5": "Soft blobs, clear edges",
  "6": "Mushy, ragged edges",
  "7": "Watery, no solid pieces",
} as const;
