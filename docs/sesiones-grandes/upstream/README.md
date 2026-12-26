# Proponer las correcciones a Pi Roam

Revisado el 26/12 contra la 1.12.0, la última publicada, y `main` en `8af3093b`. Nada de esto está publicado allá.

| Falla | Estado arriba | Qué conviene |
| --- | --- | --- |
| [El latido después de un freno](heartbeat.md) | Sin informar. Sigue en `main`. Es una decisión escrita en su diseño | Un issue nuevo |
| [El entorno sin `chord`](loads.md) | Ya informado dos veces: [#13321](https://github.com/earendil-works/pi/issues/13321) y [#13699](https://github.com/earendil-works/pi/issues/13699). Sigue en `main` | No abrir otro. Si acaso, un comentario |
| [El cambio perdido por un `undefined`](undefined.md) | Corregido en la 1.12.0 por [79ebc061](https://github.com/earendil-works/pi/commit/79ebc061f9777c9253bdb07da4dff97832f118f2) | No publicar |

## Dónde y con qué reglas

- **Lugar:** Pi Roam y Chord reciben los errores en https://github.com/earendil-works/pi/issues, con la plantilla
  [Bug Report](https://github.com/earendil-works/pi/issues/new?template=bug.yml). Es lo que dicen sus paquetes de npm.
- **[CONTRIBUTING.md](https://github.com/earendil-works/pi/blob/main/CONTRIBUTING.md):**
  - El issue se escribe **con voz propia, no con un modelo**. Lo que escriba un modelo va en un comentario aparte,
    rotulado como de IA.
  - Llenar el tracker de issues hechos por agentes, o ignorar dos veces el documento, termina en **bloqueo permanente
    de la cuenta**.
  - Corto: una pantalla.
  - Los issues de quien es nuevo se cierran solos. Los revisan a diario y reabren los que valen.
  - Los de viernes a domingo pueden quedar sin revisar.
  - Un PR, solo después de que alguien del equipo responda `lgtm`.
- **[SECURITY.md](https://github.com/earendil-works/pi/blob/main/SECURITY.md):** lo que es de seguridad va en privado, a
  `security@earendil.com`. Ninguna de las tres lo es.

Por eso acá no hay textos para pegar como issue: hay datos para que una persona escriba el suyo, y un comentario ya
rotulado como de IA.
