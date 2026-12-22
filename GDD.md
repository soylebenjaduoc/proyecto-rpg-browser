# GDD - Proyecto Isometric ARPG Social (v1.0)

## Concepto & Arquitectura Visual
- RPG cooperativo online 2D pixel art estilo anime, accesible desde navegador (bajos requisitos).
- **Perspectiva:** 100% isométrica en todas las escenas (zonas sociales, refugios, mundo abierto y mazmorras).
- **Motor técnico:** Lógica, físicas, colisiones y red en coordenadas 2D planas (`worldX`, `worldY`); proyección isométrica solo en renderizado + Z-sorting por profundidad.
- **Mapas:** Un mapa grande de mundo abierto dividido en *chunks* (accesible por portales). Dentro spawnean portales dinámicos a mazmorras por nivel. Además hay **4 estructuras emblemáticas** de jefes principales (fachada + puerta que actúa como portal a instancia separada).

## Controles & Combate (estilo LoL)
- **Click derecho:** Moverse hacia el cursor y atacar con básicos al enemigo seleccionado (desactivar `contextmenu` del navegador en el canvas).
- **Habilidades:** Teclas `Q/W/E/R` con cooldown. Soporte para *skillshots* direccionados al cursor y habilidades *target*; en el MVP implementar primero direccionadas.

## Progresión, Equipo & Aleatoriedad
- **Personaje:** Tiene nivel y XP que aumentan stats básicas.
- **Sin clases fijas:** 8 slots (`mainWeapon`, `offhand`, `helmet`, `cloak`, `chest`, `pants`, `boots`, `gloves`) de distintas rarezas.
- **Afixos/Modificadores (estilo Terraria):** Al caer un item se aplica un modificador aleatorio dentro de un rango prudente (nerfs leves y bufos moderados, nunca extremos).
- **Reaparición (5 kits básicos):** Al morir y crear personaje se elige un set inicial: `heavySword` (espada pesada), `dualDaggers` (dagas ligeras), `swordAndShield` (espada ligera + escudo), `magicStaff` (bastón mágico) o `bow` (arco y flecha). Valor de venta `0` para evitar farm infinito.

## Permadeath, Economía & Permanencia Social
- **Muerte permanente:** Morir borra el personaje y todo lo equipado.
- **Propiedad de cuenta (sobrevive a la muerte):** Oro y muebles nunca se pierden ni se comparten.
- **Refugio de guild:** Persistente e intocable para siempre (una instancia por guild con vista decorable en cuadrícula). Trofeos, adornos y muebles llevan `ownerId`: si un jugador sale de la guild, sus muebles aportados vuelven a su inventario de cuenta.
- **Cofre persistente (Enderchest):** 100% personal por cuenta (`accountId`), nunca compartido; no existe baúl de guild. Se accede desde cualquier cofre dentro de un refugio, sus ítems siguen a tu cuenta aunque cambies de guild y sobreviven a la muerte. Pocos slots iniciales, ampliables con monedas especiales de jefes de nivel máximo.

## Principios de Rendimiento
- Contenido data-driven en JSON (`/shared/data`): items, afixos, starter kits, muebles, enemigos, habilidades y jefes.
- Cliente WebGL (Phaser 3) con culling por cámara y chunks.
- Servidor autoritativo ligero: ticks de red 15-20 Hz, mensajes compactos y Area of Interest (AOI) para enviar solo entidades cercanas.