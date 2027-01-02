import type { auth } from "../en/auth";
import type { Translation } from "../namespace";

export default {
  ns: "auth",
  reviewed: false,
  text: {
    signIn: {
      title: "Iniciar sesión · Caretook",
      heading: "Inicia sesión en Caretook",
      password: "Contraseña",
      email: "Correo electrónico",
      submit: "Iniciar sesión",
      submitting: "Iniciando sesión…",
      forgot: "¿Olvidaste tu contraseña?",
      continue: "Continuar",
      passkey: "Iniciar sesión con una llave de acceso",
      signingInAs: "Inicias sesión como {{email}}",
      otherEmail: "Usar otro correo",
      usePassword: "Usar tu contraseña",
      sendEmail: "Envíame un enlace para iniciar sesión",
      passkeyStep:
        "Esta página pide iniciar sesión con una llave de acceso. Inicia sesión con la tuya para continuar.",
      backToApp: "Volver a Caretook",
      sending: "Enviando…",
      code: "Código",
      resend: "Enviar un enlace y un código nuevos",
      inviteOnly:
        "Por ahora, Caretook es solo por invitación. ¿Aún no tienes cuenta? <ask>Pide unirte</ask>.",
      haveCode: "¿Tienes un código de acceso?",
      help: "Más sobre los problemas para iniciar sesión en nuestro sitio de ayuda (en inglés)",
    },
    appBrand: {
      account: "Esta es una cuenta de Caretook. También sirve en Caretook.",
    },
    appContinue: {
      title: "Continuar",
      heading: "Continuar a {{app}}",
      intro: "Antes de iniciar sesión, lee y acepta los términos de {{app}}.",
      terms: "Términos de uso",
      privacy: "Política de privacidad",
      accept: "Acepto los términos de uso y la política de privacidad de {{app}}.",
      continue: "Continuar",
      continuing: "Continuando…",
      notTicked: "Primero marca la casilla para aceptar.",
      otherUser:
        "Ahora iniciaste sesión con otra cuenta, así que no se aceptó nada. Revisa los términos e inténtalo de nuevo.",
      invalidTitle: "Este inicio de sesión no puede continuar",
      invalid:
        "El enlace venció o la aplicación no está disponible. Vuelve a iniciar sesión desde la aplicación.",
    },
    appInvite: {
      title: "Invitación",
      heading: "Crea tu cuenta para {{app}}",
      invitedBy: "{{sender}} te invitó a {{app}}.",
      invited: "Te invitaron a {{app}}.",
      invitedToGroupBy: "{{sender}} te invitó al grupo de cuidado {{group}} en {{app}}.",
      invitedToGroup: "Te invitaron al grupo de cuidado {{group}} en {{app}}.",
      opensCaretook:
        "Te invitaron como administrador, así que esto también abre el grupo en Caretook, donde verás la información de salud de la persona a su cuidado y podrás administrar el grupo.",
      alreadyInGroup:
        "Ya estás en este grupo de cuidado en Caretook. Tu rol allí se cambia en Caretook: pídeselo a uno de sus propietarios.",
      addressHelp:
        "La invitación se envió a esta dirección. Estás creando una cuenta de Caretook: con ella inicias sesión en {{app}}.",
      createAccount: "Crear cuenta",
      creatingAccount: "Creando cuenta…",
      accountExists:
        "Esta dirección ya tiene una cuenta de Caretook. Inicia sesión con ella y luego continúa a {{app}} desde aquí.",
      accountReadyHeading: "Tu cuenta está lista",
      accountReady: "Inicia sesión para continuar a {{app}}.",
      signedInAs: "Iniciaste sesión como {{email}}.",
      going: "Yendo a {{app}}…",
      goToApp: "Ir a {{app}}",
      wrongAccountHeading: "Esta invitación es para otra dirección de correo",
      wrongAccount:
        "Iniciaste sesión como <strong>{{email}}</strong>, pero la invitación se envió a otra dirección. Cierra sesión y luego inicia sesión o crea una cuenta con la dirección a la que se envió.",
      closed: {
        notFound: {
          title: "Esta invitación no es válida",
          message:
            "Puede que el enlace esté incompleto o que una invitación más reciente lo haya reemplazado. Pide a quien te invitó que la envíe de nuevo.",
        },
        expired: {
          title: "Esta invitación venció",
          message:
            "Las invitaciones sirven durante {{days}} días. Pide a quien te invitó que envíe una nueva.",
        },
        revoked: {
          title: "Esta invitación se canceló",
          message: "Quien la envió la canceló. Pregúntale si crees que es un error.",
        },
        accepted: {
          title: "Esta invitación ya se usó",
          message: "Ya se creó una cuenta con ella. Abre la aplicación e inicia sesión.",
        },
        unavailable: {
          title: "Esta invitación no se puede usar ahora",
          message: "Crear una cuenta de esta forma no está disponible en este momento. Inténtalo más tarde.",
        },
      },
    },
    appInvites: {
      title: "Invitaciones",
      heading: "Invita a personas a {{app}}",
      intro:
        "Reciben un correo para crear una cuenta de Caretook para {{app}}. El enlace sirve durante {{days}} días.",
      send: "Enviar invitación",
      sending: "Enviando…",
      sent: "Invitación enviada a {{email}}.",
      listTitle: "Invitaciones enviadas",
      empty: "Todavía no hay invitaciones.",
      sentBy: "Enviada {{date}} por {{name}}",
      sentOn: "Enviada {{date}}",
      state: {
        usable: "Pendiente, vence {{date}}",
        expired: "Venció {{date}}",
        accepted: "Aceptada {{date}}",
        revoked: "Cancelada {{date}}",
        declined: "Rechazada {{date}}",
      },
      resend: "Reenviar",
      resendLabel: "Reenviar la invitación a {{email}}",
      resent: "Se envió de nuevo con un enlace nuevo.",
      cancel: "Cancelar",
      cancelLabel: "Cancelar la invitación a {{email}}",
      cancelling: "Cancelando…",
      cancelConfirm: "¿Cancelar la invitación a {{email}}?",
      cancelConfirmMessage: "Su enlace deja de funcionar de inmediato.",
      cancelInvite: "Cancelar invitación",
      keep: "Conservarla",
      newer: "Más recientes",
      older: "Más antiguas",
    },
    appGroups: {
      title: "Grupos",
      heading: "Tus grupos en {{app}}",
      shows:
        "Activar {{app}} para un grupo le deja ver el nombre del grupo, el nombre de la persona cuidada y las personas del grupo. Nada más del grupo le llega.",
      none: "Todavía no eres propietario ni administras ningún grupo de cuidado.",
      done: "Listo",
      refused: {
        twoFactor:
          "Primero activa la verificación en dos pasos en la <settings>configuración de tu cuenta</settings>.",
        notFound: "No eres propietario ni administras este grupo.",
        otherUser:
          "Ahora has iniciado sesión con otra cuenta, así que no cambió nada. Vuelve a cargar la página.",
        invalid: "No funcionó. Vuelve a cargar la página e inténtalo de nuevo.",
      },
    },
    ageCheck: {
      title: "Tu grupo de edad",
      why: "Algunos estados nos exigen pedírselo a tu teléfono.",
      stopTitle: "Debes tener 13 años o más para usar Caretook",
      stopWhy: "Tu teléfono indica que esta cuenta es de alguien menor de 13 años.",
      haveAccount: "¿Tienes una cuenta de Caretook?",
      deleteIt: "Mira cómo borrarla junto con sus datos.",
      ageWrong: "¿La edad es incorrecta? Corrígela en la configuración de tu teléfono y vuelve a intentarlo.",
    },
    passkeyOffer: {
      title: "Configura una llave de acceso · Caretook",
      heading: "Inicia sesión más rápido la próxima vez",
      intro:
        "Configura una llave de acceso en este dispositivo para iniciar sesión con Face ID, Touch ID o el bloqueo de pantalla: sin contraseña ni enlace por correo.",
      setUp: "Configurar llave de acceso",
      settingUp: "Configurando…",
      notNow: "Ahora no",
      cancelled: "No se configuró ninguna llave de acceso. Vuelve a intentarlo o elige Ahora no.",
      stopsPassword:
        "Cuando tengas una llave de acceso, tu contraseña sola dejará de iniciar sesión. Lo harán tu llave de acceso o un enlace o código por correo.",
      onlyPasskey:
        "Cuando tengas una llave de acceso, solo podrás iniciar sesión con una. Agrega otra en un segundo dispositivo, por si pierdes la primera.",
      askTitle: "Usa tu llave de acceso · Caretook",
      askHeading: "Usa tu llave de acceso",
      ask: "Esta cuenta tiene una llave de acceso. Inicia sesión con ella ahora, con Face ID, Touch ID o el bloqueo de pantalla.",
      askCancelled: "No se usó ninguna llave de acceso. Vuelve a intentarlo o elige Ahora no.",
    },
    nativePasskey: {
      title: "Iniciar sesión en la app · Caretook",
      heading: "Inicia sesión en la app de Caretook",
      intro: "Inicia sesión aquí con tu llave de acceso y luego volverás a la app.",
      signIn: "Iniciar sesión con una llave de acceso",
      signingIn: "Iniciando sesión…",
      back: "Volver a la app de Caretook",
      done: "Has iniciado sesión. Si la app no se abrió, toca Volver a la app de Caretook.",
      noChallenge:
        "Esta página solo funciona desde la app de Caretook. Abre la app y elige Iniciar sesión con una llave de acceso.",
      goBack: "Vuelve a la app de Caretook e inténtalo de nuevo.",
      refused:
        "No se completó el inicio de sesión con la llave de acceso. Vuelve a intentarlo o continúa con tu correo.",
    },
    agree: {
      title: "Términos de Caretook · Caretook",
      heading: "Términos de Caretook",
      intro: "Tu cuenta se creó desde otra aplicación. Antes de usar Caretook, lee y acepta sus términos.",
      continue: "Continuar",
      continuing: "Continuando…",
      signOut: "Cerrar sesión",
      signingOut: "Cerrando sesión…",
    },
    twoFactor: {
      ask: "Tu cuenta pide un segundo paso. Escribe el código de 6 dígitos de tu aplicación de autenticación.",
      askBackup:
        "Escribe uno de los códigos de respaldo que guardaste cuando activaste la verificación en dos pasos.",
      code: "Código de autenticación",
      backupCode: "Código de respaldo",
      useApp: "Usar la aplicación de autenticación",
      useBackup: "Usar un código de respaldo",
      startOver: "Empezar de nuevo",
    },
    messages: {
      wrongPassword: "Ese correo y esa contraseña no coinciden con ninguna cuenta.",
      wrongPasswordHint:
        "Si tienes llave de acceso, úsala, o un enlace o código por correo: la contraseña sola no basta.",
      wrongPasswordHintEmailOnly:
        "Si tienes llave de acceso, usa un enlace o código por correo: la contraseña sola no basta.",
      signInSent:
        "Revisa tu correo. Si {{email}} tiene una cuenta de Caretook, le enviamos un enlace para iniciar sesión y un código de 6 dígitos. Toca el enlace o escribe el código aquí. Los dos sirven durante 5 minutos. Si no llega, revisa tu carpeta de spam.",
      wrongCode: "Ese código no funcionó. Revísalo o envía uno nuevo.",
      twoFactorWrongCode:
        "Ese código no funcionó. Escribe el código que tu aplicación de autenticación muestra ahora.",
      backupCodeWrong: "Ese código de respaldo no funcionó. Revísalo o usa uno que no hayas usado antes.",
      twoFactorExpired: "Ese inicio de sesión tardó más de 10 minutos. Inicia sesión de nuevo.",
      twoFactorTooManyTries:
        "Demasiados códigos incorrectos. Inicia sesión de nuevo para volver a intentarlo.",
      linkExpired: "Ese enlace para iniciar sesión venció o ya se usó. Envíate uno nuevo.",
      resetSent:
        "Revisa tu correo. Si {{email}} tiene una cuenta de Caretook, le enviamos un enlace para elegir una contraseña nueva. Sirve una sola vez, durante una hora. Si no llega, revisa tu carpeta de spam.",
      resetExpired: "Este enlace venció o ya se usó. Pide uno nuevo.",
      passwordChanged: "Tu contraseña cambió y se cerró tu sesión en todos los demás lugares.",
      passwordsDiffer: "Las dos contraseñas no coinciden.",
      passwordTooShort: "Usa al menos 12 caracteres.",
      passwordBreached: "Esta contraseña apareció en una filtración de datos. Elige otra.",
      verifySent:
        "Si todavía hace falta confirmar {{email}}, le enviamos un enlace nuevo. Sirve durante una hora. Si no llega, revisa tu carpeta de spam.",
      verifyExpired: "Este enlace venció o ya se usó. Envíate uno nuevo.",
      emailChangeApproved:
        "Aprobaste el cambio. Enviamos un enlace a tu nueva dirección: ábrelo para terminar. Sirve durante una hora. Si no llega, revisa tu carpeta de spam.",
      emailChanged: "Tu correo cambió. Ahora es {{email}}.",
      emailChangeExpired:
        "Este enlace venció o ya se usó. Puedes empezar el cambio de nuevo en la configuración de tu cuenta.",
      twoFactorLocked: "Demasiados códigos incorrectos. Espera 15 minutos y vuelve a intentarlo.",
      tooManyTries: "Demasiados intentos. Espera un minuto y vuelve a intentarlo.",
      sessionRateLimited: "Demasiados intentos. Vuelve a intentarlo en un momento.",
      offlineTooLong: "Llevas 3 días sin conexión. Inicia sesión para continuar.",
      offline: "No pudimos conectar con Caretook. Revisa tu conexión y vuelve a intentarlo.",
      unwipedBrowser:
        "Todavía no puedes iniciar sesión aquí. No se pudo borrar de este navegador la información de la última cuenta. Cierra las demás pestañas de Caretook e inténtalo de nuevo. Si no funciona, libera espacio en este dispositivo. Si aún no funciona, borra los datos de este sitio en la configuración de tu navegador. Lo guardado en tu cuenta está a salvo.",
      unwipedApp:
        "Todavía no puedes iniciar sesión aquí. No se pudo borrar de este teléfono la información de la última cuenta. Libera espacio e inténtalo de nuevo. Si no funciona, elimina Caretook y vuelve a instalarlo. Lo guardado en tu cuenta está a salvo.",
      failed: "Algo salió mal. Vuelve a intentarlo.",
      passkeyCancelled: "No se usó ninguna llave de acceso. Vuelve a intentarlo o continúa con tu correo.",
      passkeyUnsupported: "Este navegador no puede usar llaves de acceso. Continúa con tu correo.",
      passkeyFailed: "Esa llave de acceso no funcionó. Puede que la hayan quitado. Continúa con tu correo.",
    },
  },
} satisfies Translation<typeof auth>;
