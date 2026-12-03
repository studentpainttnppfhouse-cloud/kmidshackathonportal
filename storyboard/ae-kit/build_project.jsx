/*
 * KMIDS HACK 2027 - After Effects scene builder (ExtendScript, ES3).
 * Run in AE: File > Scripts > Run Script File... and pick this file.
 * Builds the project from the assets next to this script and saves KMIDS_HACK_scene.aep beside it.
 *
 * World mapping (three.js metres -> AE pixels):
 *   AE.x = compW/2 + x*PX,  AE.y = compH/2 - y*PX,  AE.z = -z*PX
 * Camera values below were captured from the real site scene (hero-scene.tsx, opening shot, progress 0).
 */
(function () {
    var PX = 100;               // AE pixels per three.js metre
    var MODEL_SCALE = 100;      // % scale applied to GLB layers; tweak if your AE version imports at a different unit
    var FPS = 30, DUR = 10;

    // Site camera per aspect (from _build/camera.json)
    var CAMS = {
        wide:     { pos: [0, 5.5241018646869735, 11.247636486018353], dir: [0, -0.263641387565113, -0.9646207642191525], fov: 28 },
        portrait: { pos: [0, 5.071294180828437, 10.319195212706413], dir: [0, -0.2462020377716888, -0.9692185288143579], fov: 34 }
    };
    // Site lights (three.js world positions; directional lights approximated with point lights far out)
    var LIGHTS = [
        { name: "KEY (warm)",  pos: [-4.5, 8, 6.5], color: [1, 0.902, 0.769], intensity: 130 },
        { name: "RIM (cool)",  pos: [6, 4, -2],     color: [0.616, 0.714, 1],  intensity: 60 },
        { name: "FILL (pink)", pos: [2, 2, 8],      color: [1, 0.816, 0.878],  intensity: 30 }
    ];

    var root = File($.fileName).parent;
    function f(rel) { return new File(root.fsName + "/" + rel); }
    function log(s) { $.writeln(s); }
    var warnings = [];

    app.beginUndoGroup("Build KMIDS HACK scene");
    var proj = app.newProject();
    if (!proj) { proj = app.project; }

    function folder(name) { return proj.items.addFolder(name); }
    var fComps = folder("Comps"), f3D = folder("3D"), fPlates = folder("Plates"), fImages = folder("Images"), fSolids = folder("Solids");

    function importItem(rel, parent) {
        var file = f(rel);
        if (!file.exists) { warnings.push("Missing: " + rel); return null; }
        try {
            var io = new ImportOptions(file);
            var it = proj.importFile(io);
            if (parent) { it.parentFolder = parent; }
            return it;
        } catch (e) {
            warnings.push("Import failed: " + rel + " (" + e.toString() + ")");
            return null;
        }
    }

    // ---------- imports
    var plates = {
        wide:     { room: importItem("plates/room_3840x2160.png", fPlates), shadow: importItem("plates/room_contactshadow_3840x2160.png", fPlates), beauty: importItem("plates/beauty_3840x2160.png", fPlates) },
        portrait: { room: importItem("plates/room_2160x2700.png", fPlates), shadow: importItem("plates/room_contactshadow_2160x2700.png", fPlates), beauty: importItem("plates/beauty_2160x2700.png", fPlates) }
    };
    var screens = ["left", "mid", "right", "crest"];
    for (var s = 0; s < screens.length; s++) { importItem("screens/screen_" + screens[s] + ".png", fImages); }
    var logo = importItem("images/hack-logo-white.png", fImages);
    var crest = importItem("images/kmids-crest.png", fImages);

    var modelNames = ["room", "cabinet", "desk", "floaters"];
    var models = {};
    var glbOK = true;
    for (var m = 0; m < modelNames.length; m++) {
        var mi = importItem("models/" + modelNames[m] + ".glb", f3D);
        if (!mi) { glbOK = false; }
        models[modelNames[m]] = mi;
    }
    if (!glbOK) { warnings.push("GLB import unavailable (needs AE 2024+). Using the beauty render plate instead."); }

    // ---------- helpers
    function toAE(comp, p) { return [comp.width / 2 + p[0] * PX, comp.height / 2 - p[1] * PX, -p[2] * PX]; }
    function hex(h) { return [parseInt(h.substr(1, 2), 16) / 255, parseInt(h.substr(3, 2), 16) / 255, parseInt(h.substr(5, 2), 16) / 255]; }
    function fitScale(layer, comp) {
        var src = layer.source;
        if (!src) { return; }
        var k = Math.max(comp.width / src.width, comp.height / src.height) * 100;
        layer.property("ADBE Transform Group").property("ADBE Scale").setValue([k, k]);
    }
    function setRenderer(comp) {
        try {
            var list = comp.renderers, pick = null, i;
            for (i = 0; i < list.length; i++) { if (String(list[i]).toLowerCase().indexOf("advanced") >= 0) { pick = list[i]; } }
            if (!pick) { for (i = 0; i < list.length; i++) { if (String(list[i]) === "ADBE Ernst") { pick = list[i]; } } }
            if (pick) { comp.renderer = pick; } else { warnings.push("Advanced 3D renderer not found; using " + comp.renderer); }
        } catch (e) { warnings.push("Could not set renderer: " + e.toString()); }
    }
    function addEffect(layer, match, props) {
        try {
            var fx = layer.property("ADBE Effect Parade").addProperty(match);
            for (var k in props) {
                if (props.hasOwnProperty(k)) {
                    try { fx.property(k).setValue(props[k]); } catch (e1) { warnings.push(match + "." + k + " not set"); }
                }
            }
            return fx;
        } catch (e) { warnings.push("Effect missing: " + match); return null; }
    }

    // ---------- comp builder
    function buildComp(name, w, h, aspectKey) {
        var comp = proj.items.addComp(name, w, h, 1, DUR, FPS);
        comp.parentFolder = fComps;
        comp.bgColor = hex("#1f2a4f");
        setRenderer(comp);
        var P = plates[aspectKey];

        // Background plate (2D, sits behind the 3D world)
        var bg = null;
        if (glbOK && P.shadow) { bg = comp.layers.add(P.shadow); bg.name = "BG room plate (wall+floor, contact shadows)"; }
        else if (P.beauty) { bg = comp.layers.add(P.beauty); bg.name = "BG beauty render (GLB fallback)"; }
        if (bg) { fitScale(bg, comp); }

        // 3D model layers (all GLBs share one world space; origin = world 0,0,0)
        var modelLayers = [];
        if (glbOK) {
            var order = ["floaters", "desk", "cabinet"]; // room.glb imported but left off by default (plate covers it)
            for (var i = 0; i < order.length; i++) {
                try {
                    var ml = comp.layers.add(models[order[i]]);
                    ml.name = "3D " + order[i];
                    try { ml.threeDLayer = true; } catch (e3) {}
                    var tr = ml.property("ADBE Transform Group");
                    tr.property("ADBE Position").setValue(toAE(comp, [0, 0, 0]));
                    tr.property("ADBE Scale").setValue([MODEL_SCALE, MODEL_SCALE, MODEL_SCALE]);
                    modelLayers.push(ml);
                } catch (e2) { warnings.push("Could not add model layer " + order[i] + ": " + e2.toString()); }
            }
            try {
                var rl = comp.layers.add(models.room);
                rl.name = "3D room (wall+floor, off - plate used)";
                rl.property("ADBE Transform Group").property("ADBE Position").setValue(toAE(comp, [0, 0, 0]));
                rl.property("ADBE Transform Group").property("ADBE Scale").setValue([MODEL_SCALE, MODEL_SCALE, MODEL_SCALE]);
                rl.enabled = false;
                rl.moveToEnd();
                if (bg) { bg.moveToEnd(); }
            } catch (e4) { warnings.push("Could not add room model: " + e4.toString()); }
        }

        // Camera: zoom = compH/2 / tan(fovV/2)
        var C = CAMS[aspectKey];
        var zoom = (h / 2) / Math.tan(C.fov * Math.PI / 360);
        var camPos = toAE(comp, C.pos);
        var poi = toAE(comp, [C.pos[0] + C.dir[0] * 10, C.pos[1] + C.dir[1] * 10, C.pos[2] + C.dir[2] * 10]);
        var cam = comp.layers.addCamera("Site Camera (fov " + C.fov + ")", [w / 2, h / 2]);
        cam.property("ADBE Transform Group").property("ADBE Anchor Point").setValue(poi);
        cam.property("ADBE Transform Group").property("ADBE Position").setValue(camPos);
        cam.property("ADBE Camera Options Group").property("ADBE Camera Zoom").setValue(zoom);

        // Lights
        var amb = comp.layers.addLight("Ambient (hemisphere)", [w / 2, h / 2]);
        amb.lightType = LightType.AMBIENT;
        amb.property("ADBE Light Options Group").property("ADBE Light Intensity").setValue(45);
        amb.property("ADBE Light Options Group").property("ADBE Light Color").setValue(hex("#dfe6ff"));
        for (var L = 0; L < LIGHTS.length; L++) {
            var lt = comp.layers.addLight(LIGHTS[L].name, [w / 2, h / 2]);
            lt.lightType = LightType.POINT;
            lt.property("ADBE Transform Group").property("ADBE Position").setValue(toAE(comp, LIGHTS[L].pos));
            lt.property("ADBE Light Options Group").property("ADBE Light Intensity").setValue(LIGHTS[L].intensity);
            lt.property("ADBE Light Options Group").property("ADBE Light Color").setValue(LIGHTS[L].color);
            try { lt.property("ADBE Light Options Group").property("ADBE Light Casts Shadows").setValue(L === 0 ? 1 : 0); } catch (e5) {}
        }

        // Title text: KMIDS (white) HACK (pink) 2027 (white)
        var txt = comp.layers.addText("KMIDS HACK 2027");
        txt.name = "TITLE KMIDS HACK 2027";
        var srcText = txt.property("ADBE Text Properties").property("ADBE Text Document");
        var td = srcText.value;
        td.resetCharStyle();
        try { td.font = "Humane-SemiBold"; } catch (e6) { warnings.push("Font Humane-SemiBold not installed"); }
        td.fontSize = Math.round(h * 0.2);
        td.applyFill = true;
        td.fillColor = [1, 1, 1];
        td.applyStroke = false;
        td.justification = ParagraphJustification.CENTER_JUSTIFY;
        srcText.setValue(td);
        try {
            // AE 24.3+: per-character styling
            td = srcText.value;
            var cr = td.characterRange(6, 10);
            cr.fillColor = hex("#e8568f");
            srcText.setValue(td);
        } catch (e7) {
            warnings.push("Per-character colour needs AE 24.3+; colour HACK pink by hand (#e8568f).");
        }
        txt.property("ADBE Transform Group").property("ADBE Position").setValue([w / 2, h * (aspectKey === "wide" ? 0.24 : 0.2)]);

        // Logo
        if (logo) {
            var lg = comp.layers.add(logo);
            lg.name = "LOGO hack-logo-white";
            var ls = (w * 0.18) / logo.width * 100;
            lg.property("ADBE Transform Group").property("ADBE Scale").setValue([ls, ls]);
            lg.property("ADBE Transform Group").property("ADBE Position").setValue([w / 2, h * 0.9]);
        }

        // Look adjustment: light blur, glow, noise
        var adj = comp.layers.addSolid([1, 1, 1], "ADJ look (blur/glow/noise)", w, h, 1);
        adj.adjustmentLayer = true;
        adj.source.parentFolder = fSolids;
        addEffect(adj, "ADBE Gaussian Blur 2", { "ADBE Gaussian Blur 2-0001": 1.5, "ADBE Gaussian Blur 2-0003": 1 });
        addEffect(adj, "ADBE Glo2", { "ADBE Glo2-0002": 70, "ADBE Glo2-0003": 25, "ADBE Glo2-0004": 0.6 });
        addEffect(adj, "ADBE Noise", { "ADBE Noise-0001": 4 });

        // Vignette: navy solid with an inverted, feathered ellipse mask
        var vig = comp.layers.addSolid([0.047, 0.067, 0.157], "VIGNETTE", w, h, 1);
        vig.source.parentFolder = fSolids;
        var mask = vig.property("ADBE Mask Parade").addProperty("ADBE Mask Atom");
        var shp = new Shape();
        var rx = w * 0.62, ry = h * 0.62, cx = w / 2, cy = h / 2, k = 0.5523;
        shp.vertices = [[cx, cy - ry], [cx + rx, cy], [cx, cy + ry], [cx - rx, cy]];
        shp.inTangents = [[-rx * k, 0], [0, -ry * k], [rx * k, 0], [0, ry * k]];
        shp.outTangents = [[rx * k, 0], [0, ry * k], [-rx * k, 0], [0, -ry * k]];
        shp.closed = true;
        mask.property("ADBE Mask Shape").setValue(shp);
        mask.inverted = true;
        mask.property("ADBE Mask Feather").setValue([w * 0.25, w * 0.25]);
        vig.property("ADBE Transform Group").property("ADBE Opacity").setValue(55);
        return comp;
    }

    buildComp("SCENE 1080x1350", 1080, 1350, "portrait");
    var wideComp = buildComp("SCENE 1920x1080", 1920, 1080, "wide");
    wideComp.openInViewer();

    app.endUndoGroup();

    var out = f("KMIDS_HACK_scene.aep");
    try { app.project.save(out); } catch (e8) { warnings.push("Save failed: " + e8.toString()); }

    var msg = "KMIDS HACK scene built" + (glbOK ? " (GLB models)" : " (PNG fallback)") + ".\nSaved: " + out.fsName;
    if (warnings.length) { msg += "\n\nNotes:\n- " + warnings.join("\n- "); }
    log(msg);
    alert(msg);
}());
