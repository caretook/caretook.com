import type { DemoPrivacyContent } from "./demoContent";

/** The demo's privacy page in Spanish (neutral Latin American, "tú"): what the English one says, no more. */
export const demoContentEs: DemoPrivacyContent = {
  meta: {
    title: "Privacidad en la demostración",
    description: "Qué guarda de ti la demostración de Caretook, quién lo ve y cuándo se borra.",
  },
  heading: "Privacidad en la demostración",
  intro: [
    "Esta demostración es para probar Caretook con familias inventadas. Por favor, no escribas información de salud real ni nombres de personas reales.",
  ],
  sections: [
    {
      id: "what-we-keep",
      heading: "Qué guardamos",
      body: [
        "La dirección de correo que escribes, que usamos para enviarte tu enlace a la demostración. Lo que agregas o cambias en tu copia de la demostración. Los informes de problemas que nos envías: tus palabras, la imagen si adjuntas una, y datos técnicos como tu navegador y el tipo de pantalla. La dirección IP y el navegador de cada inicio de sesión, y registros básicos de conexión, que mantienen la demostración en funcionamiento y segura.",
        "Tu navegador también guarda una copia de tu demostración, para que funcione sin conexión. Al cerrar sesión se borra esa copia.",
      ],
    },
    {
      id: "sharing",
      heading: "Quién lo ve",
      body: [
        "Nuestro equipo y las empresas que alojan la demostración, la sincronizan, envían su correo y hacen funcionar las herramientas de IA que nuestro equipo puede usar con los informes de problemas. No lo vendemos ni lo usamos para publicidad.",
        "Agregamos tu dirección de correo a nuestra lista de la beta solo si pides unirte. En ese caso se queda en la lista hasta que nos pidas quitarla, aunque se borre la demostración.",
      ],
    },
    {
      id: "deletion",
      heading: "Cuándo se borra",
      body: [
        "Cuenta con que todo en la demostración se borre cada pocos días: tu cuenta de la demostración, tu dirección de correo y lo que agregaste. También puedes borrar tu cuenta cuando quieras, en Configuración, Cuenta.",
        'Algunas cosas se quedan más tiempo. Las copias de seguridad de nuestra base de datos, los correos que te enviamos y los registros de conexión desaparecen en unas cinco semanas. Si el correo a tu dirección rebota o se marca como spam, guardamos un registro de la dirección. También se queda nuestro registro de acciones del personal, que puede incluir una dirección de correo. Cuando borramos la demostración, los informes de problemas que enviaste se quedan para que podamos resolverlos, sin tu cuenta. Un informe conserva tu dirección de correo solo si marcaste "Pueden enviarme un correo electrónico para hablar de este problema" en él, para que podamos escribirte sobre él; sin esa marca, la dirección también se borra y ya no podemos saber quién envió uno, salvo que sus palabras o su imagen lo muestren. Borramos un informe 90 días después de cerrarlo. Si borras tu cuenta, tus informes se borran con ella.',
      ],
    },
  ],
  closing:
    "¿Tienes preguntas o quieres que se borre antes? Escribe a privacy@caretook.com. Nuestro [Aviso sobre datos de salud del consumidor](/es/health-data-privacy) también se aplica aquí. Caretook está a cargo de Interrobang Consulting, LLC.",
};
