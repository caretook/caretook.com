import type { visitText } from "../en/visitText";
import type { Translation } from "../namespace";

// A reworded `heading` also goes in `HEADINGS` (lib/appointments/visitPrep.ts), beside the old one: notes keep it.
export default {
  ns: "visitText",
  reviewed: false,
  text: {
    heading: "Desde tu última visita",
    title: "Desde tu última visita · {{from}} – {{to}}",
    titleUpdated: "Desde tu última visita · {{from}} – {{to}} (actualizado el {{updated}})",
    nothing: "No se registró nada en este tiempo.",
    section: {
      changes: "Cambios de medicamentos",
      medications: "Medicamentos actuales",
      missed: "Dosis sin registrar",
      vitals: "Signos vitales",
      labs: "Resultados de laboratorio",
      symptoms: "Síntomas",
      events: "Eventos",
      stays: "Hospital y otras estancias",
    },
    vital: {
      unmeasured_one: "{{vital}}: {{count}} lectura",
      unmeasured_many: "{{vital}}: {{count}} de lecturas",
      unmeasured_other: "{{vital}}: {{count}} lecturas",
      measured_one: "{{vital}}: {{count}} lectura, {{range}}, promedio {{average}}",
      measured_many: "{{vital}}: {{count}} de lecturas, {{range}}, promedio {{average}}",
      measured_other: "{{vital}}: {{count}} lecturas, {{range}}, promedio {{average}}",
      up_one: "{{vital}}: {{count}} lectura, {{range}}, promedio {{average}}, subió desde {{was}}",
      up_many: "{{vital}}: {{count}} de lecturas, {{range}}, promedio {{average}}, subió desde {{was}}",
      up_other: "{{vital}}: {{count}} lecturas, {{range}}, promedio {{average}}, subió desde {{was}}",
      down_one: "{{vital}}: {{count}} lectura, {{range}}, promedio {{average}}, bajó desde {{was}}",
      down_many: "{{vital}}: {{count}} de lecturas, {{range}}, promedio {{average}}, bajó desde {{was}}",
      down_other: "{{vital}}: {{count}} lecturas, {{range}}, promedio {{average}}, bajó desde {{was}}",
      steady_one:
        "{{vital}}: {{count}} lectura, {{range}}, promedio {{average}}, casi igual que antes ({{was}})",
      steady_many:
        "{{vital}}: {{count}} de lecturas, {{range}}, promedio {{average}}, casi igual que antes ({{was}})",
      steady_other:
        "{{vital}}: {{count}} lecturas, {{range}}, promedio {{average}}, casi igual que antes ({{was}})",
    },
    bowel: {
      untyped_one: "{{vital}}: una vez",
      untyped_many: "{{vital}}: {{count}} de veces",
      untyped_other: "{{vital}}: {{count}} veces",
      type_one: "{{vital}}: una vez, tipo {{low}}",
      type_many: "{{vital}}: {{count}} de veces, tipo {{low}}",
      type_other: "{{vital}}: {{count}} veces, tipo {{low}}",
      types_one: "{{vital}}: una vez, tipos {{low}}–{{high}}",
      types_many: "{{vital}}: {{count}} de veces, tipos {{low}}–{{high}}",
      types_other: "{{vital}}: {{count}} veces, tipos {{low}}–{{high}}",
    },
    lab: {
      latest: "{{result}} ({{date}})",
      latestBefore: "{{result}} ({{date}}). Antes: {{before}} ({{beforeDate}})",
    },
    symptom: {
      seen_one: "{{name}}: una vez",
      seen_many: "{{name}}: {{count}} de veces",
      seen_other: "{{name}}: {{count}} veces",
      worst_one: "{{name}}: una vez, intensidad máxima {{worst}}/10",
      worst_many: "{{name}}: {{count}} de veces, intensidad máxima {{worst}}/10",
      worst_other: "{{name}}: {{count}} veces, intensidad máxima {{worst}}/10",
      new_one: "{{name}}: una vez, síntoma nuevo",
      new_many: "{{name}}: {{count}} de veces, síntoma nuevo",
      new_other: "{{name}}: {{count}} veces, síntoma nuevo",
      newWorst_one: "{{name}}: una vez, intensidad máxima {{worst}}/10, síntoma nuevo",
      newWorst_many: "{{name}}: {{count}} de veces, intensidad máxima {{worst}}/10, síntoma nuevo",
      newWorst_other: "{{name}}: {{count}} veces, intensidad máxima {{worst}}/10, síntoma nuevo",
    },
    change: {
      of: "{{medication}}: {{change}} ({{date}})",
      ofUnknown: "Un medicamento: {{change}} ({{date}})",
      removed: "Cambió un medicamento eliminado ({{date}})",
      passMoved: "{{move}} ({{date}})",
    },
    missed: {
      line: "{{medication}}: {{counts}} (de {{slots}})",
      missed_one: "{{count}} sin registrar",
      missed_many: "{{count}} sin registrar",
      missed_other: "{{count}} sin registrar",
      skipped_one: "{{count}} omitida",
      skipped_many: "{{count}} de omitidas",
      skipped_other: "{{count}} omitidas",
      refused_one: "{{count}} rechazada",
      refused_many: "{{count}} de rechazadas",
      refused_other: "{{count}} rechazadas",
    },
    event: {
      titled: "{{date}}: {{title}}",
      untitled: "{{date}}: Evento",
    },
    stay: {
      ended: "{{stay}}: {{from}} – {{to}}",
      open: "{{stay}}: desde el {{from}}",
    },
  },
} satisfies Translation<typeof visitText>;
