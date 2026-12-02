# 展厅浏览器验收素材

本目录用于隔离测试库。夹具包含 Draco 压缩几何、KTX2 / Basis Universal 纹理、两个网格、两种材质和两个动画片段。

- `box-draco.bin`、`box-draco.json` 来自 Cesium 的 Box（2017），采用 CC BY 4.0。测试脚本重用压缩几何，修改了缩放、场景、物体名称及材质。[Khronos Box](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/Box)
- `dot-color.ktx2` 来自 Eric Chadwick / Darmstadt Graphics Group GmbH 的 Car Concept（2024），采用 CC BY 4.0。测试脚本原样使用纹理字节并映射到测试平面。[Khronos Car Concept](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CarConcept)
- 材料使用条件见 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。
