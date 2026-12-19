# Optional Bundled Open-Source Fonts (SIL OFL 1.1)

This directory is reserved for optional bundled **open-source** `.woff2` fonts licensed under the **SIL Open Font License 1.1 (OFL-1.1)** (for example, Noto Serif SC, Noto Sans SC, or LXGW WenKai).

## Rules

1. **No commercial / proprietary fonts**: Never commit copyrighted system or commercial fonts (such as 方正小标宋简体, 仿宋_GB2312, 楷体_GB2312, Microsoft YaHei, SimSun, etc.) into this repository.
2. **License file required**: Every bundled font family placed here must include its original `OFL.txt` / license notice alongside the `.woff2` files.
3. **File naming**: Keep `.woff2` filenames lowercase and descriptive (e.g. `noto-serif-sc-regular.woff2`).
4. **System GB/T 9704 mode**: When a user selects `system-gb9704` font mode during export, LitheDesk references fonts installed on the user's own operating system instead of bundling them.
