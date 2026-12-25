---
"@tinyhttp/send": patch
"@tinyhttp/res": patch
---

`sendFile()` and `res.download()` now return 404 by default for dotfiles and files inside dot-directories. Set `dotfiles: 'deny'` to return 403 or `dotfiles: 'allow'` to intentionally serve these files. When `root` is set, only the normalized path below it is checked.
