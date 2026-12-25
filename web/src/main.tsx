import { render } from "preact";
import { App } from "./App";
import { DemoSource } from "./source/demo/DemoSource";
import "./styles/base.css";
import "./styles/explore.css";
import "./styles/overlays.css";
import "./styles/pages.css";
import "./styles/chat.css";

function localStore(): Storage | undefined {
	try {
		return window.localStorage;
	} catch {
		return undefined;
	}
}

const source = new DemoSource(localStore());

render(
	<App source={source} onReset={() => source.reset()} />,
	document.getElementById("root")!,
);
