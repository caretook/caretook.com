import type { joining } from "../en/joining";
import type { Translation } from "../namespace";

export default {
  ns: "joining",
  reviewed: false,
  text: {
    form: {
      email: "Correo electrónico",
      name: "Tu nombre",
      password: "Contraseña",
      passwordAgain: "Repite la contraseña",
      passwordHelp: "Al menos {{min}} caracteres.",
      checkForm: "Revisa el formulario e inténtalo de nuevo.",
      goHome: "Ir a Caretook",
      continueHome: "Continuar a Caretook",
      signIn: "Iniciar sesión",
      tryAgain: "Intentar de nuevo",
      sending: "Enviando…",
      backToSignIn: "Volver a iniciar sesión",
      contactNote:
        "Todos en el grupo ven tu nombre, y los datos de contacto de tu cuenta que elijas mostrarle. El grupo también puede poner un teléfono, un correo y una dirección para ti, solo para este grupo.",
      haveAccount: "¿Ya tienes una cuenta de Caretook? <signIn>Inicia sesión</signIn>",
    },
    invite: {
      title: "Invitación · Caretook",
      heading: "Invitación",
      headingNamed: "Únete al grupo de cuidado de {{name}}",
      headingUnnamed: "Únete a un grupo de cuidado",
      wrongAccountHeading: "Esta invitación es para otro correo electrónico",
      wrongAccount:
        "Iniciaste sesión como <strong>{{email}}</strong>, pero la invitación se envió a otra dirección. Cierra la sesión y luego inicia sesión o crea una cuenta con la dirección a la que se envió.",
      signOut: "Cerrar sesión",
      signingOut: "Cerrando sesión…",
      declinedHeading: "Invitación rechazada",
      declined: "Rechazaste la invitación. Quien la envió lo verá.",
      decline: "Rechazar la invitación",
      accountReady: "Tu cuenta está lista. Inicia sesión para continuar.",
      help: "Más sobre cómo unirte en nuestro sitio de ayuda (en inglés)",
      someone: "Alguien",
      invitedBy: "{{inviter}} te invitó a unirte con el rol de {{role}}.",
      roleAs: {
        owner: "propietario",
        admin: "administrador",
        caretaker: "cuidador",
        viewer: "observador",
        easy_helper: "ayudante en vista fácil",
        easy_viewer: "observador en vista fácil",
      },
      roleMeaning: {
        owner: "Podrás leer y agregar todo lo que comparte el grupo, y administrar a sus miembros.",
        admin: "Podrás leer y agregar todo lo que comparte el grupo, y administrar a sus miembros.",
        caretaker: "Podrás leer y agregar todo lo que comparte el grupo.",
        viewer: "Podrás leer todo lo que comparte el grupo, pero no agregar nada.",
        easy_helper:
          "Verás el grupo en una vista más sencilla, donde podrás registrar el cuidado y marcar tus propias tareas.",
        easy_viewer:
          "Verás el grupo en una vista más sencilla, donde podrás leer lo que se registra y marcar tus propias tareas.",
      },
      closed: {
        notFound: {
          title: "Esta invitación no es válida",
          message:
            "Puede que el enlace esté incompleto o que una invitación más reciente lo haya reemplazado. Pide a quien te invitó que te la envíe de nuevo.",
        },
        expired: {
          title: "Esta invitación venció",
          message:
            "Las invitaciones sirven durante {{days}} días. Pide a quien te invitó que te envíe una nueva.",
          linkMessage: "Este enlace venció. Pide uno nuevo a quien lo compartió.",
        },
        revoked: {
          title: "Esta invitación se retiró",
          message: "Quien la envió la retiró. Pregúntale si crees que es un error.",
        },
        usedUp: {
          title: "Esta invitación ya se usó",
          message: "Pide a quien te invitó que te envíe una nueva.",
        },
        accepted: {
          title: "Esta invitación ya se aceptó",
          message: "Si fuiste tú, inicia sesión para ver el grupo de cuidado.",
        },
        declined: {
          title: "Esta invitación se rechazó",
          message:
            "Puedes deshacerlo hasta que venza la invitación. Después, pide a quien te invitó que te envíe una nueva.",
        },
        unavailable: {
          title: "No disponible por ahora",
          message: "Unirse con una invitación no está disponible por ahora. Inténtalo más tarde.",
        },
      },
      linkEmailHelp: "Te enviaremos un enlace por correo para confirmarlo.",
      addressHelp: "La invitación es para esta dirección.",
      createAccount: "Crear cuenta",
      creatingAccount: "Creando tu cuenta…",
      signedInAs: "Iniciaste sesión como {{email}}.",
      attested: "Quien te invitó confirmó: “{{text}}”",
      approvalNote:
        "Un propietario o administrador del grupo aprueba cada solicitud. Hasta entonces no verás nada del grupo.",
      tickToAgree: "Marca la casilla para aceptar primero.",
      ask: "Pedir unirme",
      asking: "Enviando solicitud…",
      join: "Unirme al grupo de cuidado",
      joining: "Uniéndote…",
    },
    join: {
      code: {
        heading: "¿Tienes un código de acceso?",
        intro: "Escribe el código que te dieron para crear un grupo de cuidado.",
        label: "Código de acceso",
      },
      title: "Crear un grupo de cuidado · Caretook",
      heading: "Crear un grupo de cuidado",
      recipientHeading: "¿A quién cuidas?",
      accountIntro: "Primero, tu cuenta de Caretook. Serás el propietario del grupo de cuidado.",
      continue: "Continuar",
      back: "Atrás",
      create: "Crear grupo de cuidado",
      creating: "Creando…",
      haveAccountHeading: "Ya tienes una cuenta",
      haveAccount:
        "Iniciaste sesión como <strong>{{email}}</strong>. No necesitas un código para crear otro grupo de cuidado.",
      newGroup: "Nuevo grupo de cuidado",
      closed: {
        notFound: {
          title: "Este código no es válido",
          message: "Revisa el código e inténtalo de nuevo, o pide uno nuevo a quien te lo dio.",
        },
        expired: {
          title: "Este código venció",
          message: "Pide uno nuevo a quien te lo dio.",
        },
        revoked: {
          title: "Este código ya no sirve",
          message: "Se retiró. Pide uno nuevo a quien te lo dio.",
        },
        usedUp: {
          title: "Este código ya se usó",
          message: "Ya se usó todas las veces permitidas. Pide uno nuevo a quien te lo dio.",
        },
        unavailable: {
          title: "No disponible por ahora",
          message:
            "Crear un grupo de cuidado con un código no está disponible por ahora. Inténtalo más tarde.",
        },
      },
    },
    reset: {
      title: "Restablecer tu contraseña · Caretook",
      heading: "Restablecer tu contraseña",
      changedHeading: "Contraseña cambiada",
      chooseHeading: "Elige una contraseña nueva",
      newPassword: "Contraseña nueva",
      newPasswordHelp: "Al menos {{min}} caracteres. Funcionan bien unas cuantas palabras que recuerdes.",
      again: "Escríbela otra vez",
      saving: "Guardando…",
      save: "Guardar contraseña nueva",
      ask: "Escribe tu correo electrónico y te enviaremos un enlace para elegir una contraseña nueva.",
      passkey:
        "Si tu cuenta tiene una llave de acceso, una contraseña nueva sola no basta para iniciar sesión. Usa tu llave de acceso, o un enlace o código por correo.",
      send: "Enviarme un enlace",
      sendAnother: "Enviar otro enlace",
      inTheApp: "¿Usas la app de Caretook? Ábrela e inicia sesión ahí.",
    },
    link: {
      title: "Iniciar sesión · Caretook",
      heading: "Inicia sesión en Caretook",
      tap: "Toca Continuar para usar tu enlace.",
      continue: "Continuar",
      signOutFirst: "Para usar este enlace con otra cuenta, cierra sesión primero.",
    },
    verify: {
      title: "Confirma tu correo electrónico · Caretook",
      confirmedHeading: "Correo electrónico confirmado",
      confirmedSignedIn:
        "Tu dirección de correo electrónico está confirmada. <signedIn>Iniciaste sesión.</signedIn>",
      confirmedSignedOut: "Tu dirección de correo electrónico está confirmada. Inicia sesión para continuar.",
      heading: "Confirma tu correo electrónico",
      pending:
        "Antes de usar Caretook, confirma tu dirección de correo electrónico. Enviamos un enlace a <strong>{{email}}</strong>: ábrelo en este dispositivo. Si no llega, revisa tu carpeta de spam.",
      pendingNoEmail:
        "Antes de usar Caretook, confirma tu dirección de correo electrónico. Enviamos un enlace a tu correo: ábrelo en este dispositivo. Si no llega, revisa tu carpeta de spam.",
      sendNew: "Enviar un enlace nuevo",
      changeApprovedHeading: "Cambio aprobado",
      changedHeading: "Correo electrónico cambiado",
      changeHeading: "Cambia tu correo electrónico",
      accountSettings: "Configuración de la cuenta",
    },
  },
} satisfies Translation<typeof joining>;
