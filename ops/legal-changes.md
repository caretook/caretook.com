# Changing the legal pages

How the privacy policy (`/privacy`), the terms (`/terms`) and the consumer health data notice (`/health-data-privacy`) change once people rely on them. The pages promise a notice in the app before an important change takes effect, and that a change needing someone's agreement doesn't apply to them before they agree. These steps keep both promises.

- The pages promise only what [`data-copies.md`](data-copies.md) says is true. When a vendor, a setting or a feature changes what is true, the register changes first, then the page.
- **A change to a privacy promise is the founder's call**, small or not: what is collected, why, who gets it, how long it's kept, what a deletion removes. No agent or staff member decides one.

## Which kind of change

| Kind                | What it is                                                                                                                                                                                     | Steps                               |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| **Small**           | the pages promise the same as before: a typo, a clearer sentence, a fixed link, a translation brought in line                                                                                  | _Every edit_                        |
| **Important**       | someone could care that it changed: a new kind of information, a new service provider or recipient, a new purpose, something kept longer, a promise dropped, the price, who is liable for what | _Every edit_ and _An important one_ |
| **Needs agreement** | it uses or shares what people already gave us in a way the pages they agreed to don't allow, the law asks for consent, or it takes away something the terms gave them                          | _One that needs people's agreement_ |

Unsure which? Take the stricter kind and ask the founder.

## Every edit

1. Edit the page's `content.ts` and `content.es.ts` (`apps/web/app/routes/marketing/<page>/`) together: the Spanish says the same.
2. Move `lastUpdated` in both, and that document's date in `LEGAL_VERSIONS` (`packages/data/src/domain/auth/legalRules.ts`), to the day the change takes effect. New acceptances record that version; `legalVersions.test.ts` fails when the two differ.
3. When the words beside the sign-up checkbox change, move `LEGAL_VERSIONS.wording` too.
4. Look for the same promise elsewhere: the other two pages, the FAQ, Home's privacy promise, Features, [`data-requests.md`](data-requests.md) and [`breach-procedure.md`](breach-procedure.md).

## An important one

1. **Write the text** and hold it on its branch. The founder approves the words and the day it takes effect.
2. **Post the notice before that day**: `/admin/settings`, Announcement (admins; it asks for a reason). Say what changes, from which day, and where to read more. The founder picks how long before.
   - It shows **as soon as it's saved**: it can't be scheduled, so post it on the day it should start.
   - **Set its end**, some time after the change takes effect; without one it stays until someone clears it.
   - There is one announcement at a time, so it replaces any other, and nothing may replace it before its end.
   - It's one text of at most 280 characters for everyone: write it in English and Spanish within that.
   - It shows inside the app only, and a person can dismiss it. The pages promise no email.
3. **Merge on the day**, and release it the same day: the page changes when the text reaches `main`. Text merged early goes out with the next release, before its date.
4. **Check** that `/privacy`, `/terms` or `/health-data-privacy`, and its `/es` page, show the new text and date.
5. Keep the notice's words and days: the audit log (`/admin/audit`) has each change to the announcement.

## One that needs people's agreement

**Don't ship it.** The app can't yet ask people to accept new terms, so nobody could agree, and the pages say the change doesn't apply to them until they do. It waits until the accept-again prompt (B-562) is built. Posting a notice, or someone going on using Caretook, isn't agreement.

That holds for the feature behind the change as well as the text.

## Ready wording

Text the founder has read, or reads with the rest, for something not built yet. It goes on the pages in the release that ships the feature, as _An important one_, once checked again against what was built.

### "Report a problem" (B-2065)

**Not on the pages until `problem-reports` ships.** Reread it if that work changes a fact: what is sent, who sees it, or how long it's kept. `data-copies.md` gets its row first.

Privacy policy, _What we collect_, under "Information you give us":

- EN: "If you report a problem: what you write, and technical details about the app and your device, which we show you before you send. You can also add a picture. A picture may show health information about the person being cared for."
- ES: "Si nos informas de un problema: lo que escribes, y detalles técnicos sobre la app y tu dispositivo, que te mostramos antes de enviar. También puedes agregar una imagen. Una imagen puede mostrar información de salud de la persona a la que se cuida."

Privacy policy, _How we use it_, with what staff can see:

- EN: "Our staff can see the problem reports people send us, with any picture."
- ES: "Nuestro personal puede ver los informes de problemas que nos envían, con la imagen si la hay."

Privacy policy, _How long we keep it_:

- EN: "Problem reports, with any picture: until you delete your account, or 90 days after we close the report, whichever comes first."
- ES: "Los informes de problemas, con la imagen si la hay: hasta que borres tu cuenta o hasta 90 días después de que cerremos el informe, lo que ocurra primero."

Health data notice, _Health data we collect_:

- EN: "What you send us when you report a problem: what you write, technical details we show you before you send, and a picture if you add one, which may show health information about the person being cared for. Caretook staff see it. It is deleted with your account, or 90 days after we close the report, whichever comes first."
- ES: "Lo que nos envías cuando informas de un problema: lo que escribes, detalles técnicos que te mostramos antes de enviar y, si la agregas, una imagen, que puede mostrar información de salud de la persona a la que se cuida. El personal de Caretook lo ve. Se borra con tu cuenta, o 90 días después de que cerremos el informe, lo que ocurra primero."
