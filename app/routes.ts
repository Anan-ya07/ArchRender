import {type RouteConfig, index, route} from "@react-router/dev/routes";

export default [
    index("routes/home.tsx"),
    route('visualizer/:id', './routes/visualizer.$id.tsx'),
    route('api/meshy/generate-3d', './routes/api.meshy.generate-3d.ts'),
    route('api/meshy/status/:taskId', './routes/api.meshy.status.$taskId.ts'),
    route('api/meshy/proxy-model', './routes/api.meshy.proxy-model.ts'),
] satisfies RouteConfig;
