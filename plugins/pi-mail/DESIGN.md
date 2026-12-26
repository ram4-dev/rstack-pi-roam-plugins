# Correo en Pi: diseño

Estado: leer y enviar implementados. Lo de los agentes está en [Agent access](../pi-agent-access/DESIGN.md). El uso está en el [README](README.md). Documentación oficial consultada el 23/12/2026.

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
| Lo que se escribe y se envía: reglas y estados | `letters.ts`, `letters-store.ts` |
| El protocolo de envío, y cómo queda escrito un mail | `smtp.ts`, `mime.ts` |
| A quién va, y qué es una dirección | `people.ts`, `answer.ts` |
| La pantalla para escribir | `composer.tsx`, `editor.tsx`, `rich.ts` |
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
- **Responder, A todos y Reenviar aparecen cuando nada de arriba se va a mover más,** y desde ahí no se corren solos bajo el dedo. El marco del mail avisa su alto, qué alto tiene él y si ya cargó entero: es definitivo cuando los dos altos coinciden (`safe-html.ts`, `body.tsx`). También se esperan la tipografía y la línea del remitente. Las imágenes se esperan 3 segundos; las que llegan después entran solas si los botones no están a la vista, y si no, se piden con **Mostrar imágenes**.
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
- **Listo** se guarda acá (`calm`) y marca el mail como leído en el servidor.
- **Se cuenta una vez** por cambio, para la barra y para todas las páginas.

## Cambiar la copia sin volver a bajarla

0.4.1 tira la copia si su versión no es la suya. Por eso 0.5.0 no la cambia: suma tres tablas al lado (`sign`, `calm`, `since`), en una transacción, y no toca una fila de lo que había. Un `trigger` las limpia aunque quien borre sea 0.4.1. Sin lugar en el disco, van en memoria y se reintenta.

**Lo que falta** de los mails que ya estaban son esos encabezados. Se piden con `BODY.PEEK`, que no los marca como leídos, de a 200 y con pausas; solo los de la bandeja del último mes. Hasta saberlo, un mail cuenta solo por lo que no los necesita.

0.5.1 hace lo mismo con otras dos: `trace`, cómo se mandó cada mail, y `quiet`, los remitentes en **Nunca**. 0.5.0 sigue con las suyas.

0.5.3 suma `heed` (desde cuándo mira cada cuenta), `always` (los remitentes en **Siempre**) y `risen`. Un `trigger` las limpia aunque quien quite la cuenta sea una versión anterior.

0.6.3 suma `facts` (si Google comprobó al remitente, y si responde a otro) y `own` (solo lo que escribió el remitente, y aparte lo que cita).

`test/first.test.ts` hace el mismo recorrido desde el 0.5.1 publicado, y vuelve a 0.5.1, 0.5.0 y 0.4.1. `test/waits.test.ts` parte de una copia hecha por el 0.4.1 publicado, la corta en cada paso con `SIGKILL`, sin lugar, y la vuelve a abrir con las dos versiones.

## Para el Inbox

`source.web.ts` es una copia del contrato común de Inbox. El contrato del escritorio está en su versión 4, que solo suma; las anteriores se siguen aceptando. Lo que usan los agentes no cambió.

`inbox.contract.ts` le da al servidor de Inbox lo que no se leyó, solo mientras la persona tiene prendido **Ordenar con IA** ahí. Correo no le manda nada a nadie.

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

## Enviar

### Sale una sola vez

SMTP no puede prometerlo: si la conexión se corta después de entregar el mensaje y antes de la respuesta, nadie sabe si salió. La regla es **ante la duda, no se envía de nuevo**: se dice, y decide la persona.

Cada mail es una fila en el almacén de Pi con un estado. Cada paso cambia la fila solo si estaba en el estado anterior, en una transacción: quien llega segundo no hace nada.

| Estado | Qué quiere decir | Si Pi se corta ahí |
| --- | --- | --- |
| `draft` | Se escribe | Sigue ahí |
| `queued` | Tocó Enviar; hay 10 segundos para deshacer | No sale. Al volver dice «no salió» |
| `sending` | Hablando con el servidor, sin entregarle el mensaje | No salió, seguro |
| `handed` | Se guarda **antes** de entregar el primer byte del mensaje, acá y en un archivo aparte | No se sabe |
| `sent` | El servidor contestó que lo aceptó | Salió |
| `failed` | El servidor dijo que no, o no se llegó a entregar | Se puede reintentar |
| `unknown` | Se entregó y no hubo respuesta | Se pregunta a Enviados por su `Message-ID`. Si está, salió. Si no está, sigue sin saberse: solo la persona puede reenviarlo, y se le avisa que puede llegar dos veces |

- **El archivo aparte** (`given.ts`, en la carpeta de datos de Pi) se escribe en el disco antes de entregar, y otra vez cuando el servidor acepta. Hace falta porque el almacén de Pi puede perder sus últimos cambios si se corta la luz, y porque una copia de seguridad lo devuelve más viejo: en los dos casos un mail ya enviado volvería a parecer un borrador. Al arrancar, el archivo manda.
- **Al arrancar no se envía nada.** Ni lo que estaba en cola. Vale también para una copia de Pi restaurada en otra máquina: si siguiera sola, mandaría de nuevo lo que ya mandó la original.
- **Doble toque, dos pestañas, dos equipos:** el pedido lleva el número de revisión que la persona veía. El primero pasa a `queued`; el otro recibe «ya estaba». Si el texto cambió en otro lado, no sale: se muestra lo nuevo.
- **Todos o ninguno:** si el servidor rechaza a un destinatario, no se entrega el mensaje a nadie. Así reintentar no le llega dos veces a los demás.
- **Un segundo envío** pedido por la persona busca antes en Enviados. Si el primero está, no sale otro y se dice. Lo mismo si aparece mientras espera.
- **Si el almacén de Pi falla** al anotar que se envía, no sale. Si falla después, se vuelve a anotar hasta que queda: nada dice «Enviando…» para siempre.
- **Las esperas** no usan el reloj del equipo, que puede volver atrás.
- **Lo que un servidor contesta a una búsqueda no se da por bueno.** Se lee el `Message-ID` de cada mail que devuelve, y se descartan los que no son (`#called`, `mailbox.ts`). Sin ninguno que coincida, no se sabe: ni salió, ni desde dónde, ni se borra el texto.
- **El `Message-ID` es el mismo en todos los intentos** de un mail: es lo que permite buscarlo, y muchos servidores descartan el repetido.

### Solo una persona envía

- El método que envía está en un permiso propio, «solo personas»: un agente no recibe ni el método.
- El servidor comprueba además que quien llama sea la persona dueña de la cuenta **y venga con su ingreso** (`signIn`): lo que un plugin o una tarea hace a nombre de alguien no lo trae, y se rechaza.
- **A Agent access no se le da `send`.** Su contrato lo prevé, pero ahí quien llama es otro plugin y Correo no puede comprobar que haya una persona. El borrador pasa por la página al editor, y desde ahí es un mail como cualquier otro.
- El pedido lleva lo que la pantalla mostraba (desde, para, Cc, Cco, asunto y revisión). Si no es igual a lo guardado, no sale.
- **Límite:** otro plugin instalado corre dentro del servidor de Pi con todos sus permisos. Contra eso no hay defensa posible desde acá.

### A quién va

- Las direcciones salen de lo que entendió el servidor de correo y se comprueban de nuevo: una sola forma, sin espacios, comas, saltos ni caracteres invisibles. Un dominio con letras de otro alfabeto se muestra y se envía como `xn--…`, y se avisa.
- Se muestra siempre la dirección. El nombre va al lado, y se descarta si trae una `@`: es la forma de imitar otra.
- Si `Reply-To` lleva a otra dirección que la del remitente, aunque sea del mismo dominio, se avisa y se ofrece contestar al remitente. En `gmail.com` el dominio no dice nada.
- El borrador de un lector responde al mensaje que ese lector leyó último, y no al último de la conversación. Agent access guarda cuál es; si no lo sabe, la pantalla lo dice.
- Sale desde la dirección que recibió. El servidor solo acepta las de la cuenta, las que la persona anotó, y las de su propio dominio a las que ya le llegó correo.

### Qué se escribe

- **El nombre** con el que sale es el que la persona usó la última vez desde esa dirección o esa cuenta, leído de sus Enviados.
- Texto con negrita, cursiva y listas. Se guarda como un HTML mínimo que el servidor vuelve a limpiar, y se manda en dos versiones, con y sin formato. Lo pegado entra como texto.
- **La cita es texto.** Se saca del original en el servidor (`plain-text.ts`): sin imágenes, estilos ni nada que cargue o se ejecute, ni acá ni en quien lo recibe.
- Los encabezados los arma `mime.ts`, que codifica todo lo que no sea ASCII y no deja pasar un salto de línea. El cuerpo va siempre en base64.

### Por dónde sale

- **Gmail:** `smtp.gmail.com:465`. Sirve la misma contraseña de aplicación, y también el permiso de la app propia: `mail.google.com` cubre [IMAP y SMTP](https://developers.google.com/workspace/gmail/imap/xoauth2-protocol). [Gmail guarda solo la copia en Enviados](https://support.google.com/mail/answer/78892).
- **iCloud:** `smtp.mail.me.com:587`, con cifrado obligatorio (`STARTTLS`) y [la dirección completa como usuario](https://support.apple.com/en-us/102525). La misma contraseña específica. Apple no dice si guarda la copia: se la busca por su `Message-ID` y, si no está, la pone el plugin. Antes de cada intento se vuelve a buscar.
- **No hay que volver a conectar ninguna cuenta.**
- **Un mensaje nuevo desde «Todas»** no sale hasta elegir la cuenta.
- **Desde otra dirección que la principal** no se sabe si sale hasta probarla: Gmail no rechaza un alias que no está en «Enviar correo como», pone la dirección principal en su lugar. Por eso:
  - La primera vez, el servidor no la manda sin una confirmación que dice qué dirección quedaría a la vista.
  - Después se compara el remitente de la copia que el proveedor dejó en Enviados. Si es la misma, no se pregunta más. Si es otra, se avisa y se recuerda (tabla `letter-froms`).
  - Una que no se respetó no vuelve a venir elegida. Al contestar algo que llegó a ella, **Desde** queda vacío, porque poner la principal también la mostraría.
  - iCloud puede no dejar copia propia. La que pone el plugin lleva una marca (`X-Pi-Own-Copy`) y no prueba nada: queda como «Apple la acepta, pero no muestra cómo llega».
- **Los adjuntos** suman 14 MB como mucho: en base64 pesan un tercio más, e [iCloud corta en 20 MB por mensaje](https://support.apple.com/en-us/102198).

### Qué se guarda

En el almacén de Pi, y por eso en su copia de seguridad: los borradores enteros, hasta que salen. Los adjuntos van en la carpeta de datos y no en la copia: si faltan, el mail no sale y se dice cuál. Enviado un mail y vista su copia en Enviados, se borran su texto y su cita; mientras no esté, se conservan sin límite de tiempo; queda por 30 días a quién fue, el asunto y su estado, para que un pedido repetido no lo mande de nuevo. Al quitar una cuenta, se va lo enviado desde ella; lo que se está escribiendo queda. Lo que una pestaña todavía no pudo guardar está en el navegador (`stash.ts`), aparte para cada ingreso, y se borra al cerrar la sesión. Son tablas nuevas: 0.5.3 no las ve y sigue andando.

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
- **Enviar desde el dominio por SMTP:** Apple dice que se puede [desde iCloud.com y sus dispositivos](https://support.apple.com/guide/icloud/mma473945269/icloud). De otros programas no dice nada. Si lo rechaza, se ve el motivo y no sale.
- Antes de ingresar, su servidor anuncia `IMAP4rev1`, `SASL-IR` y métodos de ingreso; ni `IDLE`, ni `MOVE`, ni carpetas especiales. Qué agrega después solo se sabe con una cuenta. Sin `IDLE`, pregunta cada dos minutos; sin lo demás, vale la tabla de arriba.

## Dependencias

Tres, con versión fija, en un solo archivo (`vendor/`, con sus licencias). Se hace así porque Pi no acepta `import()` en un plugin e `imapflow` tiene uno; de paso, instalar no necesita `npm`.

- **`imapflow` 2.15.1** (MIT): el protocolo IMAP. Es del autor de Nodemailer y tuvo versión este mes. No se usan sus atajos para mover y borrar: sin `UIDPLUS` vacían la carpeta entera.
- **`postcss` 8.5.35** (MIT): lee las hojas de estilo. Ya venía adentro de `sanitize-html`.
- **`sanitize-html` 2.19.0** (MIT): limpia el HTML con lista de lo permitido. Escribirlo a mano sería peor.

SQLite es el que trae Node.

## Entregas que faltan

**3, agentes:** hecha en Agent access. De acá salen tres cosas, solo de lectura: qué carpetas hay, cómo se llama una conversación y qué dicen sus mensajes (`hub.ts`, `plain-text.ts`). El HTML se pasa a texto sin lo que el mail oculta con sus propios estilos; lo oculto desde una hoja de estilos no se detecta.
