# Catalyst

These components come from [Catalyst](https://catalyst.tailwindui.com), the Tailwind Plus UI kit, and are used under
the [Tailwind Plus license](https://tailwindcss.com/plus/license).

They are kept as the kit ships them. A file is edited for one reason only: to take a text built into it from the screen
text files, so that it shows in every language. These files differ from the kit's `typescript/` folder:

| File                 | Differs because                                                                                                                                                                             |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `link.tsx`           | Taken from the kit's demo project: the version for the Next.js router.                                                                                                                      |
| `sidebar-layout.tsx` | Taken from the kit's demo project, which fixes the sidebar while the page scrolls. The two labels of the menu button come from the screen text files (`nav.open`, `nav.close` in `common`). |
