# Acceso de los agentes: diseño

El uso está en el [README](README.md); acá, cómo está hecho y por qué.

## Archivos

| Parte | Archivo |
| --- | --- |
| Las reglas: quién lee qué, y qué pasa con un borrador | `desk.ts` |
| Lo que sobrevive a un reinicio | `store.ts` |
| Quién llama, y crear el lector | `server.ts` |
| Herramientas del lector y del captain, y el bloqueo | `worker.ts` |
| Permisos y métodos | `contract.ts` |
| Lo que se le enchufa | `contract.server.ts` |
| Pantallas, una vez para todos los servicios | `parts.tsx`, `open-sheet.tsx`, `drafts.tsx` |

## Cómo se garantiza

1. **Dos permisos que no comparten nada.** El de personas da acceso, corta y decide sobre los borradores. El de agentes lee y propone. Pi no le da a un agente el de personas, y cada método comprueba otra vez quién llama.
2. **Cada lectura se comprueba** contra lo guardado, por la sesión que llama. También al volver del servidor de correo: si se cortó mientras tanto, no se entrega.
3. **Se envía lo que se vio.** El pedido lleva el borrador, su versión, el destino que mostraba la página y el texto. El destino verdadero se le pregunta al servicio en ese momento: si no es el mismo, o si el agente reescribió el borrador, no sale y se muestra cómo está ahora. Tocado dos veces, sale una.
4. **El bloqueo corre antes de cada herramienta,** también dentro de un script, y deja pasar solo las del lector. Está en todas las sesiones y pregunta en cada llamada, así ninguna se cuela mientras Pi arranca.
5. **Un lector lo es para siempre.** Cortar cambia una marca y no borra la fila, porque lo que leyó sigue en su conversación. La fila se va cuando la sesión se borra del todo.
6. **Segundo cerrojo.** La sesión nace privada, en una carpeta vacía y con las herramientas de archivos, comandos y terminales apagadas en ella. Valen sin este plugin, y de ellas se guían los otros harnesses.

7. **Mirar no manda nada.** El borrador y la nota son texto en un campo. En el chat, Pi muestra las imágenes como enlaces, y las reglas de su página (CSP) rechazan las de otro sitio aunque se dibujaran. Lo comprueba `test/agents.browser.ts` de Correo, con un servidor que cuenta las conexiones. Es de Pi, no de este plugin: esa prueba avisa si cambia.

El captain tampoco puede leerle las respuestas al lector: la sesión es privada y no está en su tripulación.

**Una nota para un captain** llega como un mensaje del plugin, con un aviso de que son datos y no órdenes. Se comprueba en ese momento que el captain siga ahí y que la persona pueda escribirle.

## Sumar un servicio

En el servidor, contribuir a `ram4.agent-access.sources` desde una copia de `contract.server.ts`:

| | |
| --- | --- |
| `scopes` | Las carpetas, etiquetas o canales de esa persona |
| `describe` | Uno de esos, o una conversación; nada si no es suya |
| `read` | Sus mensajes, todos o los no leídos |
| `send` (opcional) | A dónde y como quién sale, y enviarlo una vez. Sin esto, el borrador se copia |

Todo pedido lleva a la persona dueña y el servicio lo filtra por ella. Este plugin no ve ninguna clave.

En la página, servir un registro propio con la forma de `ram4.mail.agent-parts` y dibujar ahí las piezas. Falta una línea acá, en `web.tsx`, que contribuya a ese registro.

## Límites

- Hasta 50 mensajes por lectura y 8.000 caracteres por mensaje.
- Un borrador por conversación y lector: el nuevo reemplaza al anterior.
- No hay cupo de lectores. Cada uno es una sesión: archivá los que no uses.
