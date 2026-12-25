# Correo en Pi: diseño

Estado: entrega 1 (leer) implementada. La 3 (agentes) está en [Agent access](../pi-agent-access/DESIGN.md). Falta la 2 (enviar). El uso está en el [README](README.md). Documentación oficial consultada el 23/12/2026.

## Alcance

- **Gmail** e **iCloud**, con una contraseña para apps que crea la persona. Los dos por IMAP.
- En Gmail queda, plegado, el OAuth con una app propia en modo Personal. Google lo recomienda más, pero pide crear un proyecto, demasiado para quien no programa.
- Un dominio propio en iCloud+ entra con esa cuenta: no hace falta otro tipo de cuenta.
- Los servidores son fijos. Nadie escribe direcciones de servidores.

## Archivos

| Parte | Archivo |
| --- | --- |
| Conexión, copia y acciones de una cuenta | `mailbox.ts` |
| La copia local (SQLite) | `index-db.ts` |
| De quién es cada cuenta, y todo lo que pide la página | `hub.ts` |
| Contrato, permisos y rutas | `contract.ts`, `server.ts` |
| Ingreso con Google | `google.ts` |
| Única salida a la red | `network.ts` |
| Limpieza del HTML e imágenes remotas | `safe-html.ts`, `pictures.ts` |

## Privacidad

- **Una cuenta no es una cosa de Pi** (cambia lo diseñado antes). Una cosa aparece en listas, búsquedas y herramientas de agentes; una fila de la tabla del plugin, en ninguna.
- Cada fila tiene dueño. Todo pedido se filtra por la persona que llama, también las direcciones del HTML y de los adjuntos. Otra persona con rol Admin no ve ni que la cuenta existe.
- Los dos permisos del plugin son «solo personas»: un agente no recibe ninguno. Lo que un lector lee pasa por Agent access, que le pide a `agents.ts` a nombre de la persona dueña. Agregar cuentas exige Admin en Root.
- La página avisa «hay algo nuevo» con un número, sin decir qué.

## Credenciales

- Van a la bóveda (`Secrets`), atadas a la cosa «Mail». La tabla guarda solo la referencia.
- Se prueban antes de guardarse. Los métodos las reciben y ninguno las devuelve.
- Un error se reduce a una palabra de `trouble.ts` donde nace: lo que contestó el servidor no sale de ahí. `imapflow` corre sin registro, y el suyo (`pino`) ni se incluye.
- De un ingreso rechazado se guarda un código de una lista nuestra (`CODES`) y si fue con el nombre corto o la dirección completa. Lo que no está en la lista se dice `NO`, `BAD` u `OTHER`.
- Una contraseña pegada se limpia de lo que no se ve. Si tiene la forma de una para apps, va como la escribe el proveedor; si no, se avisa y va como está (`app-password.ts`).
- TLS siempre verificado, contra el nombre del servidor, y sin alternativa sin cifrar.

## Red interna

- Los servidores de correo son fijos.
- Queda un camino: las imágenes remotas, que las nombra el mail y las baja Pi. Solo `https`; se resuelve el nombre, **todas** sus direcciones tienen que ser públicas y se conecta a la que se comprobó. Cada redirección se comprueba igual. Lo mismo vale para el servidor de correo.
- Las remotas se piden al abrir el mail, salvo en Spam y salvo las de hasta dos píxeles, que solo avisan. El mail se muestra enseguida y se vuelve a dibujar con ellas.
- Los estilos del mail se leen con PostCSS y se escriben de nuevo: quedan sus reglas simples y las que dependen del ancho. No pasa nada que cargue algo de afuera, tape otra parte o cambie con el tema oscuro.
- Una imagen se acepta por sus primeros bytes, no por lo que dice ser. Un SVG, nunca.

## Contenido hostil

1. Se limpia: sin scripts, estilos sueltos, formularios, marcos ni SVG. De cada `style` se quita lo que mueve, tapa, oculta o estira.
2. Va en un marco de origen propio, sin acceso a Pi.
3. La CSP del marco no carga nada de afuera y deja correr un solo script, el nuestro, por su huella.

Un enlace dice adónde va al pararse encima; si el texto nombra otro sitio, pregunta antes de abrir. Los adjuntos se guardan con un nombre nuestro y se bajan siempre como archivo, sin carpetas ni caracteres invisibles en el nombre.

## Nada se pierde

El servidor de correo tiene siempre la razón. Lo que hace la persona se ve al instante, queda anotado en la copia y se le dice después.

| Caso | Qué hace |
| --- | --- |
| Corte antes o después de mover | Al volver pregunta si el mensaje sigue ahí, y si ya está en destino. No lo repite |
| Sin `MOVE` | Copia, comprueba, y recién entonces lo saca. Un corte en el medio deja una copia de más, nunca una de menos |
| Sin `UIDPLUS` | No vacía la carpeta, porque se llevaría lo que marcó otro programa. Queda marcado y oculto |
| Cambió `UIDVALIDITY` | Rehace la copia. Lo pendiente se busca por `Message-ID`: si no hay exactamente uno, no hace nada |
| Otro programa lo movió antes | Lo da por hecho |
| El servidor rechaza la acción | Reintenta; a la cuarta, el mensaje vuelve a verse donde estaba y se avisa |

Mover a la papelera es lo más que hace: no hay borrado definitivo.

## Qué necesita tu atención

Lo importante sin abrir, y no lo que falta contestar: muchos mails importantes no piden respuesta (#60).

`cases` (`index-db.ts`) mira los mails sin leer de la bandeja, de 30 días como mucho, y dice el motivo de cada conversación. Alcanza con uno que cuente.

- **Gmail:** la etiqueta `\Important`, que ya viene con cada mail. No se guarda aparte.
- **Una persona:** `signs.ts` separa avisos y listas por sus encabezados. `sender.ts` decide si quien nunca recibió un mail tuyo parece una persona, sumando señales: descarta con dos en contra, una de ellas propia de un programa; con menos, es un primer contacto. «Le escribiste» sale de Para y Cc de todos los Enviados, de todas tus cuentas.
- **iCloud** no tiene una marca propia. No se intenta adivinar qué aviso importa: ningún encabezado lo dice, y el texto no se lee.
- **Abrirlo** es el `\Seen` del servidor, venga de donde venga. Volver a marcarlo como no leído lo trae otra vez aunque sea viejo o estuviera en **Listo** (`risen`).
- **Listo** no marca el mail como leído: solo se guarda acá (`calm`).
- **Se cuenta una vez** por cambio, para la barra y para todas las páginas.

## Cambiar la copia sin volver a bajarla

0.4.1 tira la copia si su versión no es la suya. Por eso 0.5.0 no la cambia: suma tres tablas al lado (`sign`, `calm`, `since`), en una transacción, y no toca una fila de lo que había. Un `trigger` las limpia aunque quien borre sea 0.4.1. Sin lugar en el disco, van en memoria y se reintenta.

**Lo que falta** de los mails que ya estaban son esos encabezados. Se piden con `BODY.PEEK`, que no los marca como leídos, de a 200 y con pausas; solo los de la bandeja del último mes. Hasta saberlo, un mail cuenta solo por lo que no los necesita.

0.5.1 hace lo mismo con otras dos: `trace`, cómo se mandó cada mail, y `quiet`, los remitentes en **Nunca**. 0.5.0 sigue con las suyas.

0.5.3 suma `heed` (desde cuándo mira cada cuenta), `always` (los remitentes en **Siempre**) y `risen`. Un `trigger` las limpia aunque quien quite la cuenta sea una versión anterior.

`test/first.test.ts` hace el mismo recorrido desde el 0.5.1 publicado, y vuelve a 0.5.1, 0.5.0 y 0.4.1. `test/waits.test.ts` parte de una copia hecha por el 0.4.1 publicado, la corta en cada paso con `SIGKILL`, sin lugar, y la vuelve a abrir con las dos versiones.

## Para el Inbox

`source.web.ts` es una copia del contrato común de Inbox. El contrato del escritorio está en su versión 4, que solo suma; las anteriores se siguen aceptando. Lo que usan los agentes no cambió.

## Servidor chico

- Una conexión por cuenta, esperando en la bandeja. Todo se repasa cada 15 minutos.
- Primera copia en tandas de 200, de una cuenta por vez, con pausas. Un corte sigue donde quedó.
- Reconecta con espera creciente, de 5 segundos a 15 minutos. Contraseña rechazada o permiso vencido: se detiene, para no bloquear la cuenta. Demasiados intentos: espera 15 minutos.

Medido con 30.000 mails en tres cuentas contra Dovecot, en un servidor ARM con SSD:

| | |
| --- | --- |
| Primera copia | 13 s; lo primero se ve al segundo |
| Escrito en el disco | 82 MB, para una copia de 30 MB |
| Memoria | 85 MB más en el pico; unos 45 después |
| En reposo, un minuto | Nada escrito, 0,2 s de CPU |
| Mayor pausa de Pi | 0,12 s |
| Abrir la bandeja / buscar | 2 ms / 12 ms |

Lo de 0.5.3, con 30.000 mails inventados en tres cuentas (`npm run bench`, servidor x86_64):

| | Repartidos en un año | Todos en un mes |
| --- | --- | --- |
| Necesitan atención | 21 | 261 |
| El número de la barra, después de un cambio | 4 ms | 43 ms |
| Sin cambios | menos de 0,1 ms | menos de 0,1 ms |
| La lista, 50 filas, con eso | 5 ms | 43 ms |
| Solo sin leer | 1 ms | 1 ms |

En la notebook va a tardar más: no se midió ahí.

## Dirección de llegada

Sale de `Delivered-To` y, si no está, de `To` y `Cc`. Gana una dirección que la persona anotó; si no, otra de su mismo dominio, porque iCloud puede [recibir todo lo del dominio](https://support.apple.com/guide/icloud/mm9e3ee0680f/icloud). Queda guardada en cada mensaje (`got`) para responder desde ella.

## Lo que dicen Google y Apple

**Gmail**
- [Modo Personal](https://support.google.com/cloud/answer/15549945): sin verificación ni vencimiento a 7 días, solo para la cuenta que lo creó.
- IMAP pide el permiso [`mail.google.com`](https://developers.google.com/workspace/gmail/imap/xoauth2-protocol), que alcanza para borrar. El plugin no lo usa para eso.
- El ingreso vuelve a una [dirección local](https://developers.google.com/identity/protocols/oauth2/native-app), que es la del equipo de la persona y no la de Pi. Por eso se pega a mano.

- [Contraseña de aplicación](https://support.google.com/accounts/answer/185833): 16 letras; pide verificación en dos pasos y cae al cambiar la de la cuenta. Alcanza a todo el correo.

**iCloud**
- [Servidores y usuarios](https://support.apple.com/en-us/102525): IMAP `imap.mail.me.com:993`, con el nombre de la dirección de iCloud y, si no entra, la dirección completa. SMTP `smtp.mail.me.com:587`, con la dirección completa. La misma contraseña específica de app.
- **Cómo ingresa:** anuncia `AUTH=PLAIN` y no `LOGIN`; el plugin usa `AUTHENTICATE PLAIN`. Su «seguí» es un `+` sin espacio, e imapflow lo entiende (visto en el servidor real, sin mandar usuario ni clave).
- **Nombre corto y después la dirección completa:** se prueba la segunda aunque a la primera la rechacen, la corten o falle el servicio. Con «demasiados intentos» no, porque lo empeora.
- **Dominio propio:** exige tener una [dirección principal de iCloud](https://support.apple.com/guide/icloud/mm11db96ba8e/icloud). Apple documenta un solo ingreso por IMAP, con esa.
- **Enviar desde el dominio por SMTP:** Apple dice que se puede [desde iCloud.com y sus dispositivos](https://support.apple.com/guide/icloud/mma473945269/icloud). De otros programas no dice nada. Se prueba en la entrega 2.
- Antes de ingresar, su servidor anuncia `IMAP4rev1`, `SASL-IR` y métodos de ingreso; ni `IDLE`, ni `MOVE`, ni carpetas especiales. Qué agrega después solo se sabe con una cuenta. Sin `IDLE`, pregunta cada dos minutos; sin lo demás, vale la tabla de arriba.

## Dependencias

Tres, con versión fija, en un solo archivo (`vendor/`, con sus licencias). Se hace así porque Pi no acepta `import()` en un plugin e `imapflow` tiene uno; de paso, instalar no necesita `npm`.

- **`imapflow` 2.15.1** (MIT): el protocolo IMAP. Es del autor de Nodemailer y tuvo versión este mes. No se usan sus atajos para mover y borrar: sin `UIDPLUS` vacían la carpeta entera.
- **`postcss` 8.5.35** (MIT): lee las hojas de estilo. Ya venía adentro de `sanitize-html`.
- **`sanitize-html` 2.19.0** (MIT): limpia el HTML con lista de lo permitido. Escribirlo a mano sería peor.

SQLite es el que trae Node.

## Entregas que faltan

**2, enviar:** la respuesta sale de la dirección que recibió. Un mensaje nuevo desde «Todas» no se envía hasta elegir cuenta. El botón nombra desde dónde sale, y pregunta si no es la de siempre.

**3, agentes:** hecha en Agent access. De acá salen tres cosas, solo de lectura: qué carpetas hay, cómo se llama una conversación y qué dicen sus mensajes (`hub.ts`, `plain-text.ts`). El HTML se pasa a texto sin lo que el mail oculta con sus propios estilos; lo oculto desde una hoja de estilos no se detecta. Cuando exista enviar, se suma `send` en `agents.ts`.
