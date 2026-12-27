# Beta test coverage

The beta was tested in a browser on a separate Home Assistant dashboard. The following card types were rendered as masters and linked copies.

- Built-in cards included heading, entity, entities, tile, history graph, horizontal stack, vertical stack, picture elements, conditional and Markdown.
- Community cards included Mushroom Template Card, Mini Graph Card, Time Picker Card, Entity Progress Card Template, Config Template Card and ApexCharts Card.
- Two local custom cards were also tested, one for floor plans and one for calendars.

The conditional card was checked in both hidden and visible states. A saved change to a Markdown card in a stack appeared in the copy. A real cross-dashboard reference was found in the master editor. Detaching a Markdown copy preserved the local title and size after a reload. Cancelling preserved the link.

These checks cover rendering and selected editor flows. They do not certify every card action, custom editor or browser. No device controls were operated. Access denial was simulated in automated tests. Testing with a separate non-admin account, low-power hardware benchmarks and fresh Marketplace installation remain outstanding.
