# Faceboard Widget

A home screen widget with a configurable data source.

## Setup (iPhone)

### 1. Install Scriptable

Install [Scriptable](https://scriptable.app/) on your iPhone.

### 2. Add two scripts

Open each link below. Copy all the code into a new Scriptable script.
Use these exact names.

| Script name | Code |
| --- | --- |
| FaceboardWidgetLoader | [Copy code](https://raw.githubusercontent.com/freddiefujiwara/faceboard-widget/main/FaceboardWidgetLoader.js) |
| FaceboardWidgetSetup | [Copy code](https://raw.githubusercontent.com/freddiefujiwara/faceboard-widget/main/FaceboardWidgetSetup.js) |

You do not need to install FaceboardWidget.js.

### 3. Set your data source

1. Run **FaceboardWidgetSetup**.
2. Paste your HTTPS data source URL.
3. Tap **保存** (Save).

Use a URL that returns JSON in the supported format. The full URL is saved in Keychain. You can run Setup again to change it.

### 4. Add the widget

1. Touch and hold your iPhone home screen.
2. Add a medium Scriptable widget.
3. Edit the widget and choose **FaceboardWidgetLoader**.

Done. The loader downloads the latest widget code from GitHub.

## How it works

```text
iPhone → Loader → Client → Data source
                  GitHub    Your HTTPS URL
```

The client reads data from your server. It uses cached data when the server is offline. The loader updates the client automatically.

The current display uses the original Statusboard data format. Board JSON and the new launcher are planned next.

## Development

```sh
npm test
```

Tests use Scriptable API mocks. See [the original display design](DESIGN.md) for the current data format.
