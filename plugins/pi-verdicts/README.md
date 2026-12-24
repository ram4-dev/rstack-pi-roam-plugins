# Verdicts

Publica en GitHub el veredicto del verifier de cada captain, como el check **`rstack/verifier`**. Si lo hacés obligatorio en un repo, nada se mergea sin verificar.

## Cómo funciona

1. Un captain abre una sesión con el rol `verifier`, y su informe termina con `VEREDICTO: PASS` (o `FAIL`) y `HEAD:` con el commit completo, como pide [rstack](https://github.com/ram4-dev/rstack).
2. El plugin busca ese commit en los repos vinculados al captain y publica el check con tu GitHub App.
3. El captain recibe el informe con una línea más: qué se publicó, o por qué no.

- **Solo cuenta un verifier.** El rol lo anota Pi cuando el captain abre la sesión: un worker que escribe `PASS` no publica nada.
- **Vale para un commit.** Uno nuevo queda sin check hasta que lo verifiquen. Uno que falló no pasa después: hace falta otro commit.
- **Merge queue:** los commits que arma GitHub en la cola pasan solos si su PR pasó. Puede tardar hasta un minuto.
- **El informe no se publica,** porque puede nombrar cosas que un repo público no debería mostrar.

## Configurar

1. **Creá una GitHub App** tuya con dos permisos: *Checks: write* y *Pull requests: read*. Sin webhook.
2. **Instalala** en los repos que quieras.
3. En Pi, **Ajustes globales → Veredictos**: poné el ID de la App y pegá su clave privada. Queda en la bóveda de Pi y no se vuelve a mostrar. Lo hace solo quien es Admin.
4. **Cuando ya hayas visto el check en una PR**, hacelo obligatorio en las reglas del repo, eligiendo tu App como origen. Sin el origen, cualquiera con acceso podría publicar uno con el mismo nombre.

## Una PR sin verifier

Obligatorio quiere decir para todas, también las tuyas. En **Veredictos → Dejar pasar sin verifier** pegá su dirección: el check queda en gris y dice que la dejaste pasar vos. Vale para el commit de ese momento, y solo lo puede hacer una persona.

## Límites

- **Si Pi está apagado, no se publica nada** y las PRs esperan.
- **Quien administra el repo puede cambiar la regla.** Si tus agentes usan tu cuenta, ellos también.
- Necesita Captains 0.9.1 o posterior.

## Desarrollo

`npm run check` y `npm test`. El test con Captains usa la carpeta de al lado, o la de `CAPTAINS_DIR`.
