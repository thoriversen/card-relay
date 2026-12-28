# Card Relay

Edit a Home Assistant card once and show it on multiple dashboards. Each linked copy can have its own title, position, visibility and size.

![Adding a humidity row to the Home master also adds it to the Kitchen and Office dashboards](https://raw.githubusercontent.com/thoriversen/card-relay/29bf9b73607ab627d1d6807227a1074c22f7a54b/docs/relay-example.svg)

## Install the beta

[![Open in Home Assistant Marketplace](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=thoriversen&repository=card-relay&category=plugin)

Add this repository as a custom dashboard plugin, install Card Relay and reload your browser. If the beta release is hidden, enable pre-release versions or use the manual instructions below.

For manual installation, download [card-relay.js](https://github.com/thoriversen/card-relay/raw/main/dist/card-relay.js) into your Home Assistant www directory. Register /local/card-relay.js as a JavaScript module under dashboard resources. Use only one installation method. Reload all dashboard clients after updating.

## Create your first linked card

1. Edit a dashboard and add **Card Relay: Master**. Give it a name, choose a card and configure it with its usual editor. Save the dashboard.
2. On another view or dashboard, add **Card Relay: Link**. Select the source dashboard and master card.
3. Leave the local title blank to follow the master. Use **Layout** to size the copy. Save.
4. Edit the master and save a change. Open the linked view to check the result.

**Linked copies** in the master editor lists saved links on readable dashboards. Each entry opens the corresponding view. The scan runs only in the editor and skips automatically generated dashboards without saved views. In the link editor, **Open master view** takes you back to the source.

To stop following the master, select **Detach from master** and save the resulting ordinary card. Cancel to stay linked. Detach before deleting the master. If a link breaks, select a new source in its editor.

## YAML example

On a dashboard with URL path house-main, add a master.

~~~yaml
type: custom:card-relay-master
id: welcome
name: Welcome
card:
  type: markdown
  title: Home
  content: Welcome home
~~~

Place this link on a dashboard of your choice.

~~~yaml
type: custom:card-relay-link
dashboard: house-main
id: welcome
local_title: Hallway
grid_options:
  columns: 6
  rows: 3
~~~

## Duplicate a master on the same dashboard

1. Duplicate the master in Home Assistant and save the dashboard if prompted.
2. Edit the **copy**. Both visual editors lock while the saved cards share an ID. Home Assistant does not tell Card Relay which one was created first.
3. Select **Make independent master** on the copy, then save. It receives a new ID and a name such as **Welcome (copy)**. Cancel discards the change.

Existing links keep their original dashboard and ID. Identical duplicates can still supply the same content. If their contents already differ, links show a conflict until you separate the cards. Leave the ID on the card you want existing links to follow. Repeat for any extra duplicates.

The check applies to saved masters on one dashboard. It does not lock Home Assistant's YAML editor, layout, visibility settings or other clients. Avoid editing the same dashboard concurrently.

## Optional scaling for linked cards

Set **Content scale** to a multiplier such as `0.95` (95%). The default is 1. Arrow keys adjust it by 0.01. In YAML use `content_scale: 0.95`. Use Layout for the outer size. Detaching a link removes its scale setting.

## Upgrading from beta 1

Existing `custom:lc-master` and `custom:lc-link` cards still work as hidden aliases. Only the new types appear in the picker. Update the module and reload all dashboard clients before using new types. Keep IDs and dashboard paths unchanged if you rename types manually.

## Beta limitations

- Use saved dashboards with a URL path. Keep master IDs unique within each dashboard. Duplicating a master can duplicate its ID. Re-select the source if its dashboard URL changes.
- Card Relay uses the current Home Assistant connection. A hidden tab or sidebar entry is not an access boundary. Users need access to the relevant entities and resources. Keep secrets out of card configurations.
- Configure visibility on the outer master and each link separately. Avoid nesting Card Relay inside a master. The underlying card controls title support, sizing and availability of a visual editor.
- Home Assistant frontend updates can affect the embedded picker and editor. Test on a spare view first. If live updates are unavailable, reload the page.
- Before uninstalling, detach copies and replace each master with its inner card.

## Development

Run `node --test source.test.js` and `node build.js` with Node.js 22 or later. Commit the generated dist/card-relay.js with source changes. No runtime dependencies are bundled.

See [beta test coverage](TESTING.md). Please report the Home Assistant version, browser, card type and steps to reproduce. Remove personal data before posting screenshots or YAML.

MIT licensed.
