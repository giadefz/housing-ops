import yaml from "js-yaml";
import { profileCoverageWarnings } from "../adapters/secondary/filters/coverage.js";
import {
	buildFilterStages,
	collectFilters,
} from "../adapters/secondary/filters/registry.js";
import { createEventBusBuilder } from "../adapters/secondary/publishers/event-bus-builder.js";
import type { EventBus } from "../core/ports/event-bus.port.js";
import type { FilterPort } from "../core/ports/filter.port.js";
import type { Config } from "../core/schemas/config.js";
import type { Profile } from "../core/schemas/profile.js";
import type {
	ApplicationDependencies,
	Boot,
	RuntimeConfig,
	ScanContext,
	Wiring,
} from "./types.js";

/** Builds the stable wiring: config texts, event bus, filters, and scan context. */
export async function createWiring(
	root: string,
	dependencies: ApplicationDependencies,
	boot: Boot,
): Promise<Wiring> {
	const { storeFactory, writeInstance, clock, pack, warn } = dependencies;
	const { config, profile } = boot;
	const texts = configTexts(config);
	const runtime: RuntimeConfig = {
		providersText: texts.providers,
		pipelineText: texts.pipeline,
	};
	const publishers = createRefreshableEvents(warn, texts.publishers);
	const filters = await collectFilters(root, boot.workspace.extensionsText);
	warnOnProfileGaps({
		profile,
		pipelineText: runtime.pipelineText,
		country: pack.code,
		filters,
		warn,
	});
	const scanContext: ScanContext = {
		providersText: runtime.providersText,
		events: publishers.events,
		pipelineText: runtime.pipelineText,
		pack,
		clock,
		filters,
	};
	return {
		root,
		storeFactory,
		writeInstance,
		clock,
		pack,
		agent: dependencies.agent,
		agentLimits: dependencies.agentLimits,
		events: publishers.events,
		filters,
		runtime,
		scanContext,
		refreshConfig(next) {
			const updated = configTexts(next);
			runtime.providersText = updated.providers;
			runtime.pipelineText = updated.pipeline;
			scanContext.providersText = updated.providers;
			scanContext.pipelineText = updated.pipeline;
			publishers.update(updated.publishers);
		},
	};
}

interface ConfigTexts {
	providers: string | null;
	pipeline: string | null;
	publishers: string | null;
}

function configTexts(config: Config | null): ConfigTexts {
	if (config === null)
		return { providers: null, pipeline: null, publishers: null };
	return {
		providers: yaml.dump(config.providers),
		pipeline: yaml.dump(config.pipeline),
		publishers: yaml.dump(config.publishers),
	};
}

interface RefreshableEvents {
	events: EventBus;
	update(publishersText: string | null): void;
}

/** An event bus whose publisher subscriptions can be rebuilt after a config change. */
function createRefreshableEvents(
	warn: (message: string) => void,
	publishersText: string | null,
): RefreshableEvents {
	let inner = createEventBusBuilder(warn)
		.withPublishers(publishersText)
		.build();
	return {
		events: {
			on(event, handler) {
				inner.on(event, handler);
			},
			emit(event, payload) {
				return inner.emit(event, payload);
			},
		},
		update(next) {
			inner = createEventBusBuilder(warn).withPublishers(next).build();
		},
	};
}

interface ProfileGapInput {
	profile: Profile | null;
	pipelineText: string | null;
	country: string;
	filters: Map<string, FilterPort>;
	warn: (message: string) => void;
}

/** Reports profile fields and enabled filters that do not line up, at boot. */
function warnOnProfileGaps(input: ProfileGapInput): void {
	if (input.profile === null) return;
	const stages = buildFilterStages(
		input.pipelineText,
		input.country,
		input.filters,
	);
	const warnings = profileCoverageWarnings(stages, input.profile);
	for (const warning of warnings) input.warn(warning);
}
