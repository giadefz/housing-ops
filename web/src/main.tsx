import { render } from "preact";
import { App } from "./App";
import { readyApp } from "./pwa/install";
import { pushOn } from "./pwa/push";
import { ApiSource } from "./source/ApiSource";
import { chosenTheme, showTheme } from "./ui/theme";
import "./styles/base.css";
import "./styles/explore.css";
import "./styles/overlays.css";
import "./styles/match.css";
import "./styles/pages.css";
import "./styles/wide.css";

showTheme(chosenTheme());
readyApp();
void pushOn().catch(() => {});

const source = new ApiSource();

render(<App source={source} />, document.getElementById("root")!);
