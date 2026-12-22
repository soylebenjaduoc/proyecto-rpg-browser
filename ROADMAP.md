# Roadmap - ARPG Isométrico

## Fase 1: Esqueleto + Proyección Isométrica
- [x] Estructura monorepo TypeScript (`/client`, `/server`, `/shared`)
- [x] Vite + Phaser 3 WebGL con `pixelArt: true`, `roundPixels: true`, sin `contextmenu`
- [x] Proyección isométrica (render-only, lógica en 2D plano `worldX/worldY`), conversión clic->mundo (`iso -> world`) y Z-sorting por profundidad
- [x] Movimiento con right-click (sin `contextmenu` en canvas)
- [x] Portales entre zonas (refugio gremio con cámara fija ↔ mundo abierto con cámara siguiendo al personaje)
- [x] Chunking básico para culling de cámara

## Fase 2: Multijugador Mínimo
- [ ] Socket.IO server (15-20 Hz tick rate)
- [ ] Interpolación de movimiento cliente
- [ ] Area of Interest (AOI) para broadcasts
- [ ] Chat básico
- [ ] Login + persistencia de cuenta (`accountId`) en SQLite local

## Fase 3: Combate + Progresión
- [ ] Ataque básico con right-click
- [ ] Habilidades Q/W/E/R con cooldown (skillshots MVP)
- [ ] Sistema nivel/XP con subida de stats base
- [ ] Enemigo básico con IA simple
- [ ] Permadeath (borra personaje y equipo) + pantalla básica de muerte y reaparición
- [ ] 5 starter kits (`heavySword`, `dualDaggers`, `swordAndShield`, `magicStaff`, `bow`) con sell value `0`

## Fase 4: Equipo + Loot
- [ ] 8 slots de equipo (`mainWeapon`, `offhand`, `helmet`, `cloak`, `chest`, `pants`, `boots`, `gloves`)
- [ ] Afijos aleatorios estilo Terraria en drops (rango acotado por rareza/tipo)
- [ ] Sistema de oro persistente (sobrevive a muerte)
- [ ] Enderchest personal 100% por `accountId` (NO compartido)
- [ ] Expansión de Enderchest con monedas de boss max-level

## Fase 5: Mundo + Jefes
- [ ] Refugio de gremio persistente (zona social segura) + unirse/salir de gremio
- [ ] Colocar, mover y retirar muebles en cuadrícula isométrica (compra con oro/logros)
- [ ] Muebles con `ownerId` (retorna si sale del gremio)
- [ ] Portales de dungeon dinámicos
- [ ] 1 estructura/puerta de jefe principal como plantilla reutilizable para los 4

## Fase 6: Performance + Pulido
- [ ] Texture atlas para sprites
- [ ] Spritesheets finales (personajes, enemigos, bosses, muebles)
- [ ] Balance final en `/shared/data/*.json`
- [ ] Optimización de payloads de red
- [ ] Pruebas de carga y ajuste de tick rate

---

**Reglas:**
- Todo en `/shared/data/*.json`: items, afijos, starter kits, muebles, enemigos, skills, bosses
- Física/colisiones en 2D plano; isométrico solo render + Z-sorting
- Archivos <200 líneas, código/comentarios en inglés, respuestas en español