import { ConfigGeneric, type ConfigGenericProps, type ConfigGenericState } from '@iobroker/json-config';
import { PlanError, planChoices, readBuilding } from '../../src/lib/plan-read';
import { buildOwnScene } from '../../src/lib/own-plan';
import { buildScene, type Scene, type SceneOptions } from '../../src/lib/scene';
import { readSettings, type PlanSource, type Settings } from '../../src/lib/settings';
import type { Translate } from './look';
import { coordinate } from './sun-time';
import { listInstances, listProjects, LoadError, loadPlanFile, type PlanSocket } from './plan-load';

export interface PlanState extends ConfigGenericState {
    instances: string[];
    projects: string[];
    /** content of the project file */
    planData?: unknown;
    /** why there is none, already translated */
    planError?: string;
    loading: boolean;
    /** time zone of the house, once the adapter has told it */
    zone?: string;
}

/** What both tabs need: the settings as the adapter reads them, and the house of the plan that is chosen. */
export default abstract class PlanComponent extends ConfigGeneric<ConfigGenericProps, PlanState> {
    /** only the editor writes the instance and the project it found into the settings */
    protected readonly fillsSource: boolean = false;
    private positionOf?: { latitude: unknown; longitude: unknown; position?: { latitude: number; longitude: number } };
    private mounted = false;
    private loads = 0;
    private settingsOf?: { data: unknown; settings: Settings };
    private sceneOf?: { key: unknown[]; scene?: Scene; error?: string };
    private optionsOf?: SceneOptions;

    constructor(props: ConfigGenericProps) {
        super(props);
        this.state = { ...this.state, instances: [], projects: [], loading: true };
    }

    /** Where the house stands, from the system settings. */
    protected get position(): { latitude: number; longitude: number } | undefined {
        const { latitude, longitude } = this.props.oContext.systemConfig ?? {};
        let known = this.positionOf;
        if (!known || known.latitude !== latitude || known.longitude !== longitude) {
            const lat = coordinate(latitude, 90);
            const lon = coordinate(longitude, 180);
            known = {
                latitude,
                longitude,
                position: lat === undefined || lon === undefined ? undefined : { latitude: lat, longitude: lon },
            };
            this.positionOf = known;
        }
        return known.position;
    }

    protected get socket(): ConfigGenericProps['oContext']['socket'] {
        return this.props.oContext.socket;
    }

    protected get language(): string {
        return this.props.oContext.systemConfig?.language ?? 'en';
    }

    /** Translation with {placeholders} */
    protected tr: Translate = (key, values = {}) =>
        Object.entries(values).reduce(
            (text, [name, value]) => text.split(`{${name}}`).join(String(value)),
            this.getText(key),
        );

    /** The settings as the adapter reads them. */
    protected get settings(): Settings {
        if (this.settingsOf?.data !== this.props.data) {
            this.settingsOf = { data: this.props.data, settings: readSettings(this.props.data) };
        }
        return this.settingsOf.settings;
    }

    protected get plans(): { id: string; name: string }[] {
        return planChoices(this.state.planData);
    }

    /** How the house is built from a plan, as set in the tab for the geometry. */
    protected get sceneOptions(): SceneOptions {
        const s = this.settings;
        const next = {
            roofThickness: s.roofThickness / 100,
            atticCeiling: s.atticCeiling,
            solidRailing: s.solidRailing,
        };
        const now = this.optionsOf;
        if (
            !now ||
            now.roofThickness !== next.roofThickness ||
            now.atticCeiling !== next.atticCeiling ||
            now.solidRailing !== next.solidRailing
        ) {
            this.optionsOf = next;
        }
        return this.optionsOf ?? next;
    }

    /** The plan is the one the user draws in the settings, not one of home3d. */
    protected get own(): boolean {
        return this.settings.source.kind === 'own';
    }

    /** The house of the chosen plan, built as the adapter builds it. */
    protected get house(): { scene?: Scene; error?: string } {
        const s = this.settings;
        const options = this.sceneOptions;
        const key = this.own
            ? ['own', s.ownPlan, options, this.language]
            : [this.state.planData, s.source.plan, options, this.language];
        if (!this.sceneOf || key.length !== this.sceneOf.key.length || key.some((k, i) => k !== this.sceneOf?.key[i])) {
            this.sceneOf = { key };
            try {
                if (this.own) {
                    this.sceneOf.scene = buildOwnScene(s.ownPlan, options);
                } else if (this.state.planData !== undefined) {
                    this.sceneOf.scene = buildScene(readBuilding(this.state.planData, s.source.plan), options);
                }
            } catch (e) {
                this.sceneOf.error = this.tr(e instanceof PlanError ? 'errPlan' : 'errScene', {
                    text: e instanceof Error ? e.message : String(e),
                });
            }
        }
        return this.sceneOf;
    }

    /** Why the plan of home3d could not be read; nothing while the user draws his own. */
    protected get problem(): string | undefined {
        return this.own ? this.house.error : (this.state.planError ?? this.house.error);
    }

    async componentDidMount(): Promise<void> {
        await super.componentDidMount();
        this.mounted = true;
        await this.loadPlan();
    }

    componentWillUnmount(): void {
        this.mounted = false;
        super.componentWillUnmount();
    }

    componentDidUpdate(prevProps: ConfigGenericProps): void {
        if (prevProps.data !== this.props.data) {
            const before = readSettings(prevProps.data).source;
            const now = this.settings.source;
            if (before.instance !== now.instance || before.project !== now.project) {
                void this.loadPlan();
            }
        }
    }

    protected setSource = (source: PlanSource): void => void this.onChange('source', source);

    /**
     * Looks what there is to choose from and reads the project file that is chosen.
     *
     * @param fresh read the file again even if another tab already has it
     */
    protected loadPlan = async (fresh = false): Promise<void> => {
        const load = ++this.loads;
        const socket = this.socket as unknown as PlanSocket;
        let source = this.settings.source;
        this.setState({ loading: true });
        let next: Pick<PlanState, 'instances' | 'projects' | 'planData' | 'planError'> = {
            instances: [],
            projects: [],
            planData: undefined,
            planError: undefined,
        };
        try {
            const instances = await listInstances(socket);
            if (!source.instance && instances.length === 1) {
                source = { ...source, instance: instances[0], project: '', plan: '' };
            }
            const projects = source.instance ? await listProjects(socket, source.instance) : [];
            if (!source.project && projects.length === 1) {
                source = { ...source, project: projects[0], plan: '' };
            }
            next = { ...next, instances, projects };
            if (source.instance && source.project) {
                next.planData = await loadPlanFile(socket, source.instance, source.project, fresh);
            }
        } catch (e) {
            next.planError =
                e instanceof LoadError
                    ? `${this.tr(e.key)}${e.detail ? ` (${e.detail})` : ''}`
                    : this.tr('errLoad', { text: String(e) });
        }
        if (!this.mounted || load !== this.loads) {
            return;
        }
        this.setState({ ...next, loading: false });
        const stored = this.settings.source;
        if (this.fillsSource && (source.instance !== stored.instance || source.project !== stored.project)) {
            this.setSource(source);
        }
    };
}
