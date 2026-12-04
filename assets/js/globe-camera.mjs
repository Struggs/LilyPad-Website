export const MIN_GLOBE_ALTITUDE = 0.45;

export function createGlobeCamera(globe, element) {
    const controls = globe.controls();
    controls.minDistance = globe.getGlobeRadius() * (1 + MIN_GLOBE_ALTITUDE);
    const positions = new WeakMap();
    function read() {
        return {
            ...globe.pointOfView(),
            width: element.clientWidth,
            height: element.clientHeight,
            rotating: controls.autoRotate
        };
    }
    return {
        read,
        projector({ width, height }) {
            const camera = globe.camera();
            camera.updateMatrixWorld();
            const matrix = camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse).elements;
            return point => {
                let position = positions.get(point);
                if (!position) {
                    position = globe.getCoords(point.lat, point.lng, 0.012);
                    positions.set(point, position);
                }
                const { x, y, z } = position;
                const depth = matrix[3] * x + matrix[7] * y + matrix[11] * z + matrix[15];
                if (depth <= 0) return { x: -1, y: -1 };
                return {
                    x: (1 + (matrix[0] * x + matrix[4] * y + matrix[8] * z + matrix[12]) / depth) * width / 2,
                    y: (1 - (matrix[1] * x + matrix[5] * y + matrix[9] * z + matrix[13]) / depth) * height / 2
                };
            };
        },
        subscribe(listener) {
            const notify = () => listener({ rotating: controls.autoRotate });
            controls.addEventListener("change", notify);
            const observer = new ResizeObserver(notify);
            observer.observe(element);
            return () => {
                controls.removeEventListener("change", notify);
                observer.disconnect();
            };
        },
        focus(point, altitude = 0.85) {
            controls.autoRotate = false;
            globe.pointOfView({ lat: point.lat, lng: point.lng, altitude: Math.max(MIN_GLOBE_ALTITUDE, altitude) }, 750);
        }
    };
}
