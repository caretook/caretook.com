import type { emails } from "../en/emails";
import type { Translation } from "../namespace";

export default {
  ns: "emails",
  reviewed: false,
  text: {
    greeting: {
      plain: "Hola:",
      named: "Hola, {{name}}:",
    },
    testMessage: {
      subject: "Un mensaje de prueba para {{name}}",
      button: "Abrir Caretook",
      footer: "Este es un mensaje de prueba de Caretook. Puedes ignorarlo.",
    },
    verifyEmail: {
      subject: "Confirma tu correo para Caretook",
      preview: "Confirma tu dirección de correo para empezar a usar Caretook.",
      body: "Confirma que esta es tu dirección de correo para terminar de configurar tu cuenta de Caretook.",
      button: "Confirmar mi correo",
      footer: "Este enlace funciona durante una hora. Si no lo pediste, puedes ignorar este correo.",
    },
    resetPassword: {
      subject: "Restablece tu contraseña de Caretook",
      preview: "Elige una contraseña nueva para Caretook.",
      body: "Alguien pidió restablecer la contraseña de tu cuenta de Caretook. Elige una nueva aquí:",
      button: "Elegir una contraseña nueva",
      footer:
        "Este enlace funciona una sola vez, durante una hora. Si no lo pediste, ignora este correo: tu contraseña no cambia.",
    },
    groupInvite: {
      subject: "{{inviter}} te invitó al grupo de cuidado de {{group}} en Caretook",
      subjectNoInviter: "Alguien te invitó al grupo de cuidado de {{group}} en Caretook",
      preview: "Únete al grupo de cuidado de {{group}} en Caretook.",
      body: "{{inviter}} te invitó a unirte al grupo de cuidado de {{group}} en Caretook con el rol de {{role}}. Caretook ayuda a la familia y a quienes ayudan a compartir lo que pasa con el cuidado de alguien.",
      bodyNoInviter:
        "Alguien te invitó a unirte al grupo de cuidado de {{group}} en Caretook con el rol de {{role}}. Caretook ayuda a la familia y a quienes ayudan a compartir lo que pasa con el cuidado de alguien.",
      button: "Ver la invitación",
      help: "¿Es tu primera vez en Caretook? Lee qué pasa después (en inglés).",
      footer:
        "La invitación funciona durante {{days}} días y solo con esta dirección de correo. Si no la esperabas, puedes ignorar este correo.",
    },
    appInvite: {
      subject: "{{inviter}} te invitó a {{app}}",
      subjectNoInviter: "Te invitaron a {{app}}",
      preview: "Crea tu cuenta para {{app}}.",
      body: "{{inviter}} te invitó a {{app}}. Caretook gestiona las cuentas de {{app}}, así que crearás una cuenta de Caretook para usarla.",
      bodyNoInviter:
        "Te invitaron a {{app}}. Caretook gestiona las cuentas de {{app}}, así que crearás una cuenta de Caretook para usarla.",
      groupSubject: "{{inviter}} te invitó al grupo de cuidado {{group}} en {{app}}",
      groupSubjectNoInviter: "Te invitaron al grupo de cuidado {{group}} en {{app}}",
      groupBody:
        "{{inviter}} te invitó al grupo de cuidado {{group}} en {{app}}. Caretook gestiona las cuentas de {{app}}, así que crearás una cuenta de Caretook para usarla.",
      groupBodyNoInviter:
        "Te invitaron al grupo de cuidado {{group}} en {{app}}. Caretook gestiona las cuentas de {{app}}, así que crearás una cuenta de Caretook para usarla.",
      button: "Aceptar la invitación",
      footer:
        "Caretook gestiona las cuentas de {{app}}. La invitación funciona durante {{days}} días y solo con esta dirección de correo. Si no la esperabas, puedes ignorar este correo.",
    },
    joinRequested: {
      subject: "{{who}} pidió unirse al grupo de cuidado de {{group}}",
      preview: "{{who}} espera tu respuesta.",
      body: "{{who}} ({{email}}) usó un enlace de invitación para pedir unirse al grupo de cuidado de {{group}} con el rol de {{role}}. No puede ver nada del grupo hasta que un propietario o administrador lo apruebe.",
      button: "Responder a la solicitud",
      footer:
        "Si no conoces a esta persona, rechaza la solicitud y revoca el enlace si llegó más lejos de lo que querías.",
    },
    joinApproved: {
      subject: "Ya formas parte del grupo de cuidado de {{group}}",
      preview: "Se aprobó tu solicitud para unirte al grupo de cuidado de {{group}}.",
      body: "Se aprobó tu solicitud para unirte al grupo de cuidado de {{group}} en Caretook. Tienes el rol de {{role}}.",
      button: "Abrir el grupo de cuidado",
    },
    joinDeclined: {
      subject: "Tu solicitud para unirte al grupo de cuidado de {{group}}",
      preview: "No se aprobó tu solicitud para unirte al grupo de cuidado de {{group}}.",
      body: "No se aprobó tu solicitud para unirte al grupo de cuidado de {{group}} en Caretook. Si crees que es un error, pregúntale a la persona que compartió el enlace.",
      button: "Abrir Caretook",
    },
    ownerInvite: {
      subject: "Tu grupo de cuidado para {{group}} está listo en Caretook",
      preview: "Empieza el grupo de cuidado de {{group}} en Caretook.",
      body: "El equipo de Caretook creó un grupo de cuidado para {{group}} y te puso a cargo como propietario. Caretook ayuda a la familia y a quienes ayudan a compartir lo que pasa con el cuidado de alguien. Cuando te unas, podrás invitar a las demás personas que ayudan.",
      button: "Configurar tu grupo de cuidado",
      footer:
        "La invitación funciona durante {{days}} días y solo con esta dirección de correo. Si no la esperabas, puedes ignorar este correo.",
    },
    accessCodeExistingAccount: {
      subject: "Crear un grupo de cuidado en Caretook",
      preview: "Ya tienes una cuenta de Caretook.",
      body: "Alguien intentó crear un grupo de cuidado en Caretook con tu dirección. Ya tienes una cuenta, así que no se creó nada.",
      ifYou: "Si fuiste tú, inicia sesión y elige Nuevo grupo de cuidado.",
      button: "Iniciar sesión en Caretook",
      footer: "Si no fuiste tú, puedes ignorar este correo: tu cuenta no cambió.",
    },
    signInEmail: {
      subject: "Tu enlace y código para iniciar sesión en Caretook",
      preview: "Inicia sesión en Caretook con un toque o con un código.",
      tap: "Toca el botón para iniciar sesión en Caretook en este dispositivo.",
      button: "Iniciar sesión en Caretook",
      orCode: "O escribe este código en la pantalla de inicio de sesión de Caretook:",
      footer:
        "El enlace funciona una sola vez, y el enlace y el código funcionan durante cinco minutos. Si no los pediste, puedes ignorar este correo: nadie puede iniciar sesión sin ellos.",
    },
    demoLink: {
      first: {
        subject: "Tu demostración de Caretook está lista",
        preview: "Abre la demostración y explórala. No necesitas contraseña.",
        body: "Aquí tienes tu enlace a la demostración de Caretook. Inicia tu sesión sin contraseña y te muestra familias inventadas que puedes explorar y cambiar.",
        footer: "Este enlace funciona durante una hora. Si no lo pediste, puedes ignorar este correo.",
      },
      back: {
        subject: "Tu enlace para volver a la demostración de Caretook",
        preview: "Abre la demostración de nuevo. No necesitas contraseña.",
        body: "Aquí tienes un enlace nuevo a tu demostración de Caretook. Inicia tu sesión sin contraseña.",
        footer:
          "Este enlace funciona una sola vez, durante cinco minutos. Si no lo pediste, puedes ignorar este correo.",
      },
      button: "Abrir la demostración",
      deleted:
        "Por favor, no escribas información de salud real: cuenta con que todo en la demostración se borre cada pocos días.",
    },
    reminder: {
      subject: "{{summary}} · {{when}}",
      place: "En {{place}}",
      openEvent: "Abrir en Caretook",
      openTodo: "Abrir la tarea",
      why: "Recibes estos correos porque activaste los recordatorios por correo del grupo de cuidado de {{name}} en Caretook.",
      turnOff: "Desactivar los recordatorios por correo",
    },
    unsubscribe: {
      ask: {
        title: "¿Desactivar los recordatorios por correo?",
        body: "Dejarás de recibir recordatorios por correo de este grupo de cuidado. Puedes volver a activarlos en Caretook, en los ajustes de recordatorios de este grupo.",
        button: "Desactivar los recordatorios por correo",
      },
      done: {
        title: "Los recordatorios por correo están desactivados",
        body: "No recibirás recordatorios por correo de este grupo de cuidado. <again>Vuelve a activarlos</again> en los ajustes de recordatorios de este grupo.",
      },
      notValid: {
        title: "Este enlace no es válido",
        body: "Desactiva los recordatorios por correo en Caretook, en los ajustes de recordatorios del grupo.",
      },
      failed: {
        title: "Algo salió mal",
        body: "Vuelve a intentar con el enlace en un minuto.",
      },
    },
    assistantsRequested: {
      subject: "{{member}} pidió activar los asistentes en el grupo de cuidado de {{group}}",
      preview: "{{member}} quiere conectar su asistente de IA.",
      body: "{{member}} quiere conectar su propio asistente de IA, como Claude o ChatGPT, al grupo de cuidado de {{group}} en Caretook. Solo un propietario puede permitirlo, en la configuración del grupo, en Asistentes.",
      button: "Abrir Asistentes",
      footer:
        "Nada cambia a menos que lo actives. Puedes desactivarlo cuando quieras, y eso desconecta todos los asistentes.",
    },
    staffGroupChange: {
      subject: "El equipo de Caretook cambió los miembros del grupo de cuidado de {{group}}",
      preview: "Un cambio en los miembros del grupo de cuidado de {{group}}.",
      ownerInvited:
        "El equipo de Caretook invitó a {{email}} a ser propietario del grupo de cuidado de {{group}}.",
      madeOwner:
        "El equipo de Caretook hizo propietario del grupo de cuidado de {{group}} a {{member}} (antes tenía el rol de {{from}}).",
      roleChanged:
        "El equipo de Caretook cambió el rol de {{member}} de {{from}} a {{to}} en el grupo de cuidado de {{group}}.",
      removed: "El equipo de Caretook quitó a {{member}} ({{from}}) del grupo de cuidado de {{group}}.",
      button: "Ver los miembros",
      footer:
        "El equipo cambia los miembros de un grupo solo cuando una familia lo pide. Si no lo esperabas, escribe a {{support}} y lo revisaremos.",
    },
    approveEmailChange: {
      subject: "Aprueba tu nuevo correo de Caretook",
      preview: "Aprueba el cambio de tu correo de Caretook.",
      body: "Pediste cambiar tu correo de Caretook a {{email}}.",
      button: "Aprobar el cambio",
      footer:
        "Este enlace funciona durante una hora. Si no fuiste tú, ignora este correo y cambia tu contraseña.",
    },
    confirmNewEmail: {
      subject: "Confirma tu nuevo correo de Caretook",
      preview: "Confirma esta dirección para terminar de cambiar tu correo de Caretook.",
      body: "Confirma que este es tu nuevo correo de Caretook.",
      button: "Confirmar mi nuevo correo",
      footer: "Este enlace funciona durante una hora. Si no lo pediste, puedes ignorar este correo.",
    },
    twoFactorChanged: {
      on: {
        subject: "La verificación en dos pasos está activada en tu cuenta de Caretook",
        sentence: "Se activó la verificación en dos pasos en tu cuenta de Caretook.",
      },
      off: {
        subject: "La verificación en dos pasos está desactivada en tu cuenta de Caretook",
        sentence: "Se desactivó la verificación en dos pasos en tu cuenta de Caretook.",
      },
      staffReset: {
        subject: "El equipo de Caretook desactivó tu verificación en dos pasos",
        sentence:
          "El equipo de Caretook desactivó la verificación en dos pasos de tu cuenta y cerró la sesión en todos los dispositivos, así que iniciar sesión ya no pide un código.",
      },
      button: "Abrir la configuración de la cuenta",
      footer:
        "Si no fuiste tú, o no lo esperabas, cambia tu contraseña y escribe a {{support}} para que lo revisemos.",
    },
    passkeyChanged: {
      added: {
        subject: "Se agregó una llave de acceso a tu cuenta de Caretook",
        sentence:
          "Se agregó una llave de acceso a tu cuenta de Caretook. Ahora puede iniciar sesión con Face ID, Touch ID o el bloqueo de pantalla del dispositivo.",
        password:
          "Tu contraseña sola no basta para iniciar sesión mientras la cuenta tenga una llave de acceso.",
        passkeyOnly:
          "Ahora solo una llave de acceso te permite iniciar sesión. Agrega otra en un segundo dispositivo, por si pierdes la primera.",
        footer:
          "Si no fuiste tú, o no lo esperabas, quita la llave de acceso en la configuración de la cuenta, cambia tu contraseña y escribe a {{support}} para que lo revisemos.",
      },
      removed: {
        subject: "Se quitó una llave de acceso de tu cuenta de Caretook",
        sentence: "Se quitó una llave de acceso de tu cuenta de Caretook. Ya no puede iniciar sesión.",
        password: "Tu contraseña vuelve a iniciar sesión.",
        passkeyOnly: "Tu contraseña o un enlace o código por correo vuelven a servir para iniciar sesión.",
        footer:
          "Si no fuiste tú, o no lo esperabas, cambia tu contraseña y escribe a {{support}} para que lo revisemos.",
      },
      staffRemoved: {
        subject: "El equipo de Caretook quitó tus llaves de acceso",
        sentence:
          "El equipo de Caretook quitó las llaves de acceso de tu cuenta y cerró la sesión en todos los dispositivos. Inicia sesión con un enlace o código por correo y luego agrega una llave de acceso nueva en la configuración de la cuenta.",
        footer: "Si no lo pediste, escribe a {{support}} para que lo revisemos.",
      },
      button: "Abrir la configuración de la cuenta",
    },
    passkeyOnlySignIn: {
      subject: "Inicia sesión en Caretook con tu llave de acceso",
      only: "En esta cuenta solo se inicia sesión con una llave de acceso.",
      lost: "Si la perdiste, pide a otro administrador de Caretook que la quite de tu cuenta.",
      footer: "Si no pediste iniciar sesión, puedes ignorar este correo.",
    },
    waitlistInvite: {
      subject: "Tu invitación a Caretook",
      preview: "Tu lugar en Caretook está listo.",
      body: "Gracias por pedir unirte a Caretook: tu lugar está listo. Caretook ayuda a la familia y a quienes ayudan a compartir lo que pasa con el cuidado de alguien.",
      codeIntro: "Usa este código de acceso para crear tu cuenta y empezar tu grupo de cuidado:",
      button: "Empezar tu grupo de cuidado",
      help: "¿Es tu primera vez en Caretook? Lee cómo configurar tu grupo de cuidado, paso a paso (en inglés).",
      footer:
        "El código funciona una vez, durante {{days}} días. Si no pediste unirte, puedes ignorar este correo.",
    },
  },
} satisfies Translation<typeof emails>;
