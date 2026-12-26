# Inbox: diseño

El uso está en el [README](README.md). Issue #35. Rama eligió una entrada para todo, y un número que cuenta solo lo que necesita su atención.

| Parte | Archivo |
| --- | --- |
| Lo que da un servicio | `source.web.ts` |
| Cuáles se buscan | `services.ts`, `feeds.tsx` |
| Los pedidos de los agentes | `agents.tsx` |
| Juntar | `merge.ts` |
| La entrada de la barra, y cuándo se oculta el botón de Pi | `rail.tsx`, `inbox.module.css` |
| Que un servicio que falla no arrastre al resto | `guard.tsx`, `broken.ts` |

## Por qué no en la bandeja de Pi

Muestra pedidos y nada más: un plugin no puede sumarle filas, filtros ni búsqueda. Disfrazar un mail de pedido copia su texto en los datos de Pi, lo deja en el Historial y solo permite contestar o rechazar (`test/pi-inbox.test.ts`). Al revés sí se puede: `RequestInbox`, `useRequest` y `RequestSheet` son públicos.

## Junta la página, no el servidor

Cada servicio le contesta a quien mira, como en su propia sección. No aparece ningún método que lea todo, así que ningún agente lo tiene, y no hay otra copia de los mensajes. La IA de WhatsApp vive dentro de un chat y no ve nada más.

`merged` no muestra nada anterior a lo más viejo que dio un servicio que tiene más: podría faltar algo en el medio.

## La fila

Una sola para los tres servicios (`ListRow`, `list.tsx`). El servicio da datos, no dibujo.

- **Una sola escala:** leído, no leído y necesita atención son tres pasos del mismo contraste, en fondo, peso y texto. Lo abierto se marca con un borde.
- **El rojo es solo de lo que necesita atención:** su punto y los números. El de lo no leído es del color informativo, y no del acento como en Correo.
- **El ancho decide, no el equipo** (`@container`): un renglón desde 44rem, dos si hay menos. En dos renglones, las etiquetas y la dirección van como texto junto a la cuenta.
- **Un chat silenciado con mensajes** se ve como leído y conserva su cantidad.

`test/inbox.browser.ts` mide 4,5:1 en cada texto, en cada nivel, en claro y oscuro, con RAM4 y con el tema de Pi. Falla si dos niveles comparten fondo o si cada uno no resalta más que el anterior.

## Salir de atención

- **Correo y WhatsApp** guardan cada uno lo suyo. Los que solo avisan no tienen dónde (`asides`): lo que pasaste a **Listo** va en una preferencia (`requests-aside`, `aside.ts`), igual en todas tus páginas. Vuelve solo si hay algo posterior (`mark`).
- **Nueve segundos después,** cuando ya no se puede deshacer, el servicio se entera: una sesión queda leída en Pi y un aviso de Automatizaciones, visto.
- **`look`** le dice a un servicio cuándo mirás una conversación: sube cada vez que la tocás y es 0 si su pestaña está oculta. Sin eso, un mail nuevo en una pestaña ya abierta quedaba pegado.
- **Lo que necesita atención se pide aparte,** entero: puede ser más viejo que las primeras 50 filas.
- **Deslizar a la derecha** es de Pi: abre su barra. Por eso las opciones salen hacia la izquierda.

## Correo solo y Correo acá

| En Correo | Acá |
| --- | --- |
| Fondo, punto y negrita en lo no leído; adjuntos, destacado, etiquetas, dirección y cantidad | Igual |
| `e`, `#`, `u`, `s`, `j`, `k` y `/` | Igual, y también en la fila enfocada |
| Archivar o borrar cierra la pestaña, con deshacer | Igual |
| Carpetas, filtro por cuenta o por dirección, traer más antiguos y buscar en el servidor | No están: **Correo** → **Abrir Correo** |

## Lo mismo, una vez

- **`about`** dice de qué es una fila (`session:<id>`). De varias sobre lo mismo se ve una: la primera de `FIRST` (`services.ts`) que espera. Con ella en **Listo**, las demás también (`once`, `notices.ts`).
- **`origin`** es de quién es un aviso que se repite. Una persona no lo lleva: tres conversaciones con ella son tres.
- **La barra y la lista** pasan por las mismas funciones, así que cuentan igual.
- **Un collie que contestó no suma.** Pi no dice a quién le contestó, y la mayoría de las veces es a su rebaño.

## Ordenar con IA

- **Quién hace qué:** cada servicio da lo que no se leyó, mensaje por mensaje (`incoming.ts`, copiado como `inbox.contract.ts`). `rules.ts` decide lo seguro, `private.ts` lo que no sale y cuánto del resto, `ask.ts` lo que se le dice al modelo, `model.ts` el pedido, y `sorter.ts` el orden, los topes y las fallas.
- **El mensaje es de un desconocido.** El modelo no tiene herramientas, ve un mensaje por vez y solo puede contestar una palabra de `LABELS`; cualquier otra cosa se descarta. El motivo que se ve lo escribimos nosotros, así que nada de afuera se repite.
- **Una vez:** se anota antes de mandarlo. Si falla después, no se manda de nuevo y queda la regla de su servicio.
- **Ante la duda, no toca nada.** Una conversación con algo sin clasificar, o sin leer desde antes, sigue como la dejó su servicio. Con un solo mensaje importante alcanza para que entre.
- **`careful`:** si el modelo ve un engaño pero ese remitente ya había escrito hace más de una semana, se muestra con un aviso. Eso lo sabe Correo y no se le manda al modelo.
- **La página** pone lo dicho encima de lo que da cada servicio (`sorted.ts`), en la lista y en el número de la barra. Los servicios no cambian: apagado, todo es como era.
- **Lo guardado** va por huella (`nameOf`): ni direcciones ni teléfonos.
- **La plata:** se reserva antes lo más que puede costar, sin contar con la caché. Sin precio conocido se usa el de DeepSeek.

## Sumar un servicio

1. Copiar `source.web.ts` en su plugin y servir `sourceOf("<nombre>")` desde su `web.tsx`, con `compose: ([first]) => first?.value`, y contribuirle su `Source`.
2. Mientras un `Feed` con `instead` esté dibujado, no mostrar su entrada de la barra (`elsewhere.ts` de WhatsApp).
3. Sumarlo en `services.ts` y en `useServices`. Si solo avisa, con `asides` y `href` alcanza: no guarda nada ni dibuja una conversación (`source.tsx` de Automatizaciones).

Lo sirve el servicio, y no Inbox, porque contribuir a algo que nadie sirve deja un error en la página de quien no tiene Inbox. Los archivos se copian porque un plugin instalado solo no puede importar de otro.

**Correo** sirve `ram4.mail.source` desde 0.5.0, con una copia igual de este archivo (`test/services.test.ts`). `answers: false` dice que desde ahí no se contesta todavía. Sin eso, Inbox no dice de dónde sale ni para quién: lo dice el editor de Correo, porque al reenviar o al cambiarlo no es quien está en la fila.

**WhatsApp** publicó el suyo en 0.2.0, más angosto y con la misma forma. No se tocó: `test/services.test.ts` comprueba que entra.

## Ningún pedido se pierde

El botón de Pi se oculta solo con `data-inbox-rail="whole"`, que exige que los pedidos hayan contestado, que haya tantas filas como dice la cuenta y que ninguno haya fallado al dibujarse. Lo demás lo deja a la vista: un error, una entrada que no carga, el plugin apagado. Si Pi le cambia el nombre al botón, la regla no encuentra nada que ocultar.

`test/inbox.browser.ts` rompe una copia del plugin de cinco maneras y comprueba que el botón esté y que el pedido se pueda abrir.

## Falta

- Filtrar por persona, y unir a mano a la misma persona en dos servicios. `person` y `people` ya están en el contrato.
