'use client'
/* eslint-disable */
import React, { useRef, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import * as THREE from "three";

const ForceGraph3D = dynamic(() => import("react-force-graph-3d"), {
  ssr: false,
});

type SkillNode = {
  id: string;
  name: string;
  level?: number;
  score?: number | null;
};

type SkillLink = {
  source: string | SkillNode;
  target: string | SkillNode;
};

type SkillGraph = {
  name: string;
  nodes: SkillNode[];
  links: SkillLink[];
};

const emptyGraph: SkillGraph = {
  name: "",
  nodes: [],
  links: [],
};

function isGraph(value: any) {
  return (
    value &&
    typeof value === "object" &&
    Array.isArray(value.nodes) &&
    Array.isArray(value.links)
  );
}

function cloneGraph(graph: SkillGraph): SkillGraph {
  return {
    name: graph.name,
    nodes: graph.nodes.map((node) => ({ ...node })),
    links: graph.links.map((link) => ({
      source:
        typeof link.source === "object" && link.source !== null
          ? link.source.id
          : link.source,
      target:
        typeof link.target === "object" && link.target !== null
          ? link.target.id
          : link.target,
    })),
  };
}

function normalizeGraph(item: any, index: number, fallbackName?: string): SkillGraph | null {
  const graphSource = isGraph(item) ? item : isGraph(item?.graph) ? item.graph : null;

  if (!graphSource) {
    return null;
  }

  return {
    name:
      item?.name ||
      item?.person ||
      item?.title ||
      fallbackName ||
      `第 ${index + 1} 位`,
    nodes: graphSource.nodes,
    links: graphSource.links,
  };
}

function normalizeGraphs(rawData: any): SkillGraph[] {
  const listSource = Array.isArray(rawData)
    ? rawData
    : Array.isArray(rawData?.people)
    ? rawData.people
    : Array.isArray(rawData?.persons)
    ? rawData.persons
    : Array.isArray(rawData?.graphs)
    ? rawData.graphs
    : Array.isArray(rawData?.data)
    ? rawData.data
    : null;

  if (listSource) {
    return listSource
      .map((item: any, index: number) => normalizeGraph(item, index))
      .filter(Boolean) as SkillGraph[];
  }

  if (isGraph(rawData)) {
    return [normalizeGraph(rawData, 0, rawData.name || "預設樹")!];
  }

  if (rawData && typeof rawData === "object") {
    return Object.entries(rawData)
      .map(([key, value], index) => normalizeGraph(value, index, key))
      .filter(Boolean) as SkillGraph[];
  }

  return [];
}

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

function getNodeColor(level?: number) {
  if (level === 1) {
    return "#007BFF";
  }

  if (level === 2) {
    return "#28A745";
  }

  if (level === 3) {
    return "#FFC107";
  }

  return "#66ccff";
}

function getScoreRatio(score?: number | null) {
  if (typeof score !== "number" || Number.isNaN(score)) {
    return 0;
  }

  return Math.min(Math.max(score / 10, 0), 1);
}

function createFilledSphereTexture(fillRatio: number, fillColor: string) {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;

  const ctx = canvas.getContext("2d")!;
  const emptyColor = "#1f2937";
  const borderColor = "rgba(255,255,255,0.38)";
  const fillHeight = canvas.height * fillRatio;
  const fillTop = canvas.height - fillHeight;

  ctx.fillStyle = emptyColor;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = fillColor;
  ctx.fillRect(0, fillTop, canvas.width, fillHeight);

  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, canvas.width - 10, canvas.height - 10);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;

  return texture;
}

function SkillTree3D({ data }: { data: SkillGraph }) {
  const fgRef = useRef<any>(null);

  useEffect(() => {
    if (fgRef.current) {
      fgRef.current.cameraPosition({ z: 200 });
    }
  }, [data.name]);

  return (
    <ForceGraph3D
      key={data.name}
      ref={fgRef}
      graphData={data}
      nodeAutoColorBy="level"
      nodeThreeObject={(node: any) => {
        const score = typeof node.score === "number" ? node.score : 0;
        const fillRatio = getScoreRatio(node.score);
        const nodeColor = getNodeColor(node.level);
        const geometry = new THREE.SphereGeometry(7 + Math.min(score, 10) * 0.6, 32, 32);
        const material = new THREE.MeshStandardMaterial({
          map: createFilledSphereTexture(fillRatio, nodeColor),
          roughness: 0.72,
          metalness: 0.08,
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

  const [graphs, setGraphs] = useState<SkillGraph[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    const fetchData = async () => {
      try {
        const response = await fetch('./api/dataFetch', { cache: "no-store" }); // 正確的 API 端點
        if (!response.ok) {
          throw new Error('Failed to fetch data');
        }
        const result = await response.json();
        const nextGraphs = normalizeGraphs(result);
        setGraphs(nextGraphs);
        setActiveIndex(0);
        setErrorMessage(nextGraphs.length ? "" : "skill_graph.json 沒有可顯示的樹資料");
      } catch (error) {
        console.error('Error fetching data:', error);
        setErrorMessage("資料讀取失敗，請確認 Data/skill_graph.json 格式正確");
      }
    };

    fetchData();
  }, []);

  const activeGraph = graphs[activeIndex] ? cloneGraph(graphs[activeIndex]) : emptyGraph;

  return (
    <div style={{ height: "100vh", background: "#111", position: "relative" }}>
      {graphs.length > 1 && (
        <div
          style={{
            position: "absolute",
            top: 16,
            left: 16,
            zIndex: 10,
            display: "flex",
            flexWrap: "wrap",
            gap: 8,
            maxWidth: "calc(100vw - 32px)",
          }}
        >
          {graphs.map((graph, index) => (
            <button
              key={`${graph.name}-${index}`}
              type="button"
              onClick={() => setActiveIndex(index)}
              style={{
                border: "1px solid rgba(255,255,255,0.28)",
                borderRadius: 6,
                padding: "8px 12px",
                cursor: "pointer",
                background: activeIndex === index ? "#f8fafc" : "rgba(17,17,17,0.72)",
                color: activeIndex === index ? "#111827" : "#f8fafc",
                fontSize: 14,
                lineHeight: 1,
                backdropFilter: "blur(8px)",
              }}
            >
              {graph.name}
            </button>
          ))}
        </div>
      )}

      {errorMessage ? (
        <div
          style={{
            height: "100%",
            display: "grid",
            placeItems: "center",
            color: "#f8fafc",
            padding: 24,
            textAlign: "center",
          }}
        >
          {errorMessage}
        </div>
      ) : (
        <SkillTree3D data={activeGraph} />
      )}
    </div>
  );
}
