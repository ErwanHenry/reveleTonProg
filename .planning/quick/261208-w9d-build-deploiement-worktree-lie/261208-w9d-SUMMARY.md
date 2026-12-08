---
quick_id: 261208-w9d
status: complete
date: 2026-12-08
---

# Résumé

La build scellée de l'automate fonctionne depuis son worktree dédié. Cause des refus du 2026-12-08 : le dossier d'administration attendu était calculé sous `<racine>/.git`, faux pour un worktree lié. Les mises en ligne faites à la main depuis le dépôt principal passaient, ce qui masquait le défaut.
