import type React from 'react';
import EditorPage from './EditorPage';
import PlanComponent from './PlanComponent';
import { coordinate } from './sun-time';

/** The plan of home3d with the zones the sun shall not reach: drawn in 2D, shown live in 3D with the sun on them */
export default class ShadingEditor extends PlanComponent {
    protected readonly fillsSource = true;
    private positionOf?: { latitude: unknown; longitude: unknown; position?: { latitude: number; longitude: number } };

    /** Where the house stands, from the system settings. */
    private get position(): { latitude: number; longitude: number } | undefined {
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

    renderItem(): React.JSX.Element {
        const { scene } = this.house;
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
                onSource={this.setSource}
                onReload={() => void this.loadPlan(true)}
                onZones={zones => void this.onChange('zones', zones)}
                onMirrors={keys => void this.onChange('mirrors', keys)}
                onOwnMirrors={mirrors => void this.onChange('ownMirrors', mirrors)}
                onObstacles={obstacles => void this.onChange('obstacles', obstacles)}
                onOwnPlan={plan => void this.onChange('ownPlan', plan)}
            />
        );
    }
}
