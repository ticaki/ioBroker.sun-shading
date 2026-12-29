import type React from 'react';
import EditorPage from './EditorPage';
import { readSensorPlace } from '../../src/lib/settings';
import PlanComponent from './PlanComponent';
import { changeSensor, sensorRows } from './sensor-rows';
import type { PlanSocket } from './plan-load';
import { houseZone } from './sun-time';

/** The plan of home3d with the zones the sun shall not reach: drawn in 2D, shown live in 3D with the sun on them */
export default class ShadingEditor extends PlanComponent {
    protected readonly fillsSource = true;
    async componentDidMount(): Promise<void> {
        const { adapterName, instance } = this.props.oContext;
        // without an answer the time zone of the browser counts
        (this.socket as unknown as PlanSocket)
            .getState(`${adapterName}.${instance}.info.timezone`)
            .then(state => this.setState({ zone: houseZone(state?.val) }))
            .catch(() => undefined);
        await super.componentDidMount();
    }

    renderItem(): React.JSX.Element {
        const { scene } = this.house;
        const rows = sensorRows((this.props.data as Record<string, unknown> | undefined)?.sensors);
        const lightSensors = rows.flatMap((row, index) => {
            const place = row.enabled ? readSensorPlace(row.place) : undefined;
            return place ? [{ index, name: row.name || row.id, place }] : [];
        });
        return (
            <EditorPage
                t={this.tr}
                lang={this.language}
                dark={this.props.oContext.themeType === 'dark'}
                settings={this.settings}
                instances={this.state.instances}
                projects={this.state.projects}
                plans={this.plans}
                loading={this.state.loading}
                error={this.problem}
                scene={scene}
                sceneOptions={this.sceneOptions}
                position={this.position}
                zone={this.state.zone ?? houseZone(undefined)}
                onSource={this.setSource}
                onReload={() => void this.loadPlan(true)}
                onZones={zones => void this.onChange('zones', zones)}
                onMirrors={keys => void this.onChange('mirrors', keys)}
                onOwnMirrors={mirrors => void this.onChange('ownMirrors', mirrors)}
                onObstacles={obstacles => void this.onChange('obstacles', obstacles)}
                lightSensors={lightSensors}
                onLightSensor={(index, place) => void this.onChange('sensors', changeSensor(rows, index, { place }))}
                onOwnPlan={plan => void this.onChange('ownPlan', plan)}
            />
        );
    }
}
