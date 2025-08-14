'use client'
/* eslint-disable */
import React, { useRef, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import * as THREE from "three";

const ForceGraph3D = dynamic(() => import("react-force-graph-3d"), {
  ssr: false,
});

function createTextSprite(text: string) {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d")!;
  const fontSize = 80;
  ctx.font = `${fontSize}px Arial`;
  const textWidth = ctx.measureText(text).width;
  canvas.width = textWidth + 40;
  canvas.height = fontSize + 40;

  // 字體設定（要重設，因為改 canvas 大小會清空）
  ctx.font = `${fontSize}px Arial`;
  ctx.textBaseline = "top";
  ctx.fillStyle = "white";
  ctx.fillText(text, 20, 20);

  const texture = new THREE.CanvasTexture(canvas);
  texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;

  const material = new THREE.SpriteMaterial({ map: texture, transparent: true });
  const sprite = new THREE.Sprite(material);

  // 依 canvas 大小調整比例，這邊可以調整文字大小
  const scaleFactor = 0.1;
  sprite.scale.set(canvas.width * scaleFactor, canvas.height * scaleFactor, 1);

  // 文字位置往前一點，不會被球體擋住
  sprite.position.set(0, 8, 6);

  return sprite;
}

function SkillTree3D({ data }: any) {
  const fgRef = useRef<any>(null);

  useEffect(() => {
    if (fgRef.current) {
      fgRef.current.cameraPosition({ z: 200 });
    }
  }, []);

  return (
    <ForceGraph3D
      ref={fgRef}
      graphData={data}
      nodeAutoColorBy="level"
      nodeThreeObject={(node: any) => {
        const geometry = new THREE.SphereGeometry(5 + node.score, 16, 16);
        const material = new THREE.MeshStandardMaterial({
          color:
            node.level === 1
              ? "#007BFF"
              : node.level === 2
              ? "#28A745"
              : node.level === 3 ?
              "#FFC107"
              :"#66ccff",
          opacity: 0.8 - 0.1 * (5 - node.score),
          transparent: true,
        });
        const sphere = new THREE.Mesh(geometry, material);

        // 用 Group 把球跟文字包起來
        const group = new THREE.Group();
        group.add(sphere);

        // 文字標籤
        const textSprite = createTextSprite(node.name);
        group.add(textSprite);

        return group;
      }}
      linkColor={() => "#999"}
      linkWidth={1}
      linkDirectionalParticles={1}
      linkDirectionalParticleWidth={1}
      backgroundColor="#111"
    />
  );
}


export default function App() {

  const [data, setData] = useState(
//     {
//   nodes: [
//     { id: "1", name: "軟體工程基礎", level: 1, score: 5 },
//     { id: "1.1", name: "程式語言基礎", level: 2, score: 4 },
//     { id: "1.1.1", name: "Python", level: 3, score: 5 },
//     { id: "1.1.2", name: "JavaScript", level: 3, score: 5 },
//     { id: "1.1.3", name: "Tailwind", level: 3, score: 3 },
//     { id: "2", name: "後端開發", level: 1, score: 4 },
//     { id: "2.3", name: "網路與通訊", level: 2, score: 4 },
//     { id: "2.3.1", name: "WebSocket", level: 3, score: 4 },
//   ],
//   links: [
//     { source: "1", target: "1.1" },
//     { source: "1.1", target: "1.1.1" },
//     { source: "1.1", target: "1.1.2" },
//     { source: "1.1", target: "1.1.3" },
//     { source: "2", target: "2.3" },
//     { source: "2.3", target: "2.3.1" },
//   ],

// }
);

  useEffect(() => {
    const fetchData = async () => {
      try {
        const response = await fetch('./api/dataFetch'); // 正確的 API 端點
        if (!response.ok) {
          throw new Error('Failed to fetch data');
        }
        const result = await response.json();
        setData(result);
      } catch (error) {
        console.error('Error fetching data:', error);
      }
    };

    fetchData();
  }, []);

  return (
    <div style={{ height: "100vh", background: "#111" }}>
      <SkillTree3D data={data} />
    </div>
  );
}
