'use client'
/* eslint-disable */
import React, { useRef, useEffect, useMemo, useState } from "react";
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
  personCode?: string;
  supervisorLevel?: string;
  nineBox?: string;
  department?: string;
};

type FieldStats = {
  name: string;
  average: number;
  median: number;
  standardDeviation: number;
};

type RankedGraph = {
  graph: SkillGraph;
  matchPercent: number;
  weightedScore: number;
  totalWeight: number;
  details: {
    name: string;
    score: number | null;
    weight: number;
    average: number;
    median: number;
    standardDeviation: number;
    averageMet: boolean;
    minimumMet: boolean;
    medianMet: boolean;
    stdMet: boolean;
    selectedStandardMet: boolean;
    selectedThreshold: number;
    fieldPercent: number;
  }[];
};

type StandardMode = "median" | "average" | "minimum";

type RecommendationGraph = {
  graph: SkillGraph;
  recommendationScore: number;
  groupDetails: {
    name: string;
    score: number;
    weight: number;
    weightedScore: number;
  }[];
};

type SfiaMapping = {
  version: string;
  mappingScope: string;
  source: {
    name: string;
    url: string;
    accessedDate: string;
  };
  sfiaFactors: Record<string, { name: string; zhName: string }>;
  trees: {
    id: string;
    name: string;
    children: {
      id: string;
      name: string;
      sfia: {
        code: string;
        fit: "high" | "medium" | "low";
        reason: string;
      }[];
    }[];
  }[];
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
    personCode: graph.personCode,
    supervisorLevel: graph.supervisorLevel,
    nineBox: graph.nineBox,
    department: graph.department,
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
      graphSource.nodes?.find((node: SkillNode) => node.level === 0)?.name ||
      (item?.personId ? `第${item.personId}位人員` : `第 ${index + 1} 位`),
    nodes: graphSource.nodes,
    links: graphSource.links,
    personCode: item?.personCode,
    supervisorLevel: item?.supervisorLevel,
    nineBox: item?.nineBox,
    department: item?.department,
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

function formatNumber(value: number) {
  return Number.isInteger(value) ? String(value) : value.toFixed(2);
}

function median(values: number[]) {
  if (!values.length) {
    return 0;
  }

  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);

  if (sorted.length % 2) {
    return sorted[middle];
  }

  return (sorted[middle - 1] + sorted[middle]) / 2;
}

function standardDeviation(values: number[], average: number) {
  if (!values.length) {
    return 0;
  }

  const variance =
    values.reduce((total, value) => total + Math.pow(value - average, 2), 0) /
    values.length;
  return Math.sqrt(variance);
}

function buildSfiaGraph(mapping: SfiaMapping | null): SkillGraph {
  if (!mapping) {
    return emptyGraph;
  }

  const nodes: SkillNode[] = [
    {
      id: "sfia-soft-skills",
      name: `${mapping.version} 軟實力對應`,
      level: 0,
      score: null,
    },
  ];
  const links: SkillLink[] = [];

  mapping.trees.forEach((group) => {
    nodes.push({
      id: group.id,
      name: group.name,
      level: 1,
      score: null,
    });
    links.push({ source: "sfia-soft-skills", target: group.id });

    group.children.forEach((child) => {
      nodes.push({
        id: child.id,
        name: child.name,
        level: 2,
        score: null,
      });
      links.push({ source: group.id, target: child.id });

      child.sfia.forEach((sfiaItem) => {
        const factor = mapping.sfiaFactors[sfiaItem.code];
        const nodeId = `${child.id}.${sfiaItem.code}`;
        nodes.push({
          id: nodeId,
          name: factor
            ? `${factor.zhName} ${sfiaItem.code}`
            : sfiaItem.code,
          level: sfiaItem.fit === "high" ? 3 : sfiaItem.fit === "medium" ? 4 : 5,
          score: null,
        });
        links.push({ source: child.id, target: nodeId });
      });
    });
  });

  return {
    name: `${mapping.version} 軟實力對應`,
    nodes,
    links,
  };
}

function SfiaOrthogonalTree({
  mapping,
  scrollRef,
  onGroupPositions,
}: {
  mapping: SfiaMapping;
  scrollRef: React.RefObject<HTMLDivElement | null>;
  onGroupPositions: (positions: Record<string, number>) => void;
}) {
  const rowHeight = 56;
  const groupGap = 22;
  const leftWidth = 220;
  const middleWidth = 260;
  const rightWidth = 190;
  const padding = 28;
  const scrollTopPadding = 84;
  const nodeHeight = 36;
  const nodeRadius = 6;
  const groupCenterX = padding + leftWidth / 2;
  const childCenterX = padding + leftWidth + 60 + middleWidth / 2;
  const sfiaCenterX = padding + leftWidth + 60 + middleWidth + 60 + rightWidth / 2;
  const width = padding * 2 + leftWidth + middleWidth + rightWidth + 120;

  let cursorY = padding;
  const groupPositions: Record<string, number> = {};
  const groups = mapping.trees.map((group) => {
    const children = group.children.map((child) => {
      const sfiaNodes = child.sfia.map((item) => {
        const y = cursorY + rowHeight / 2;
        cursorY += rowHeight;
        return { item, y };
      });
      const y = (sfiaNodes[0].y + sfiaNodes[sfiaNodes.length - 1].y) / 2;
      return { child, sfiaNodes, y };
    });
    const y = (children[0].y + children[children.length - 1].y) / 2;
    groupPositions[group.id] = Math.max(0, y + scrollTopPadding - 120);
    cursorY += groupGap;
    return { group, children, y };
  });
  const height = cursorY + padding;

  useEffect(() => {
    onGroupPositions(groupPositions);
  }, [mapping]);

  const elbowPath = (fromX: number, fromY: number, toX: number, toY: number) => {
    const midX = (fromX + toX) / 2;
    return `M ${fromX} ${fromY} H ${midX} V ${toY} H ${toX}`;
  };

  return (
    <div ref={scrollRef} className="sfia-2d-scroll">
      <svg
        className="sfia-2d-tree"
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label="SFIA 潛力地圖"
      >
        {groups.map(({ group, children, y }) => (
          <g key={`${group.id}-links`}>
            {children.map(({ child, y: childY, sfiaNodes }) => (
              <g key={`${child.id}-links`}>
                <path
                  className="orthogonal-link group-link"
                  d={elbowPath(groupCenterX + leftWidth / 2, y, childCenterX - middleWidth / 2, childY)}
                />
                {sfiaNodes.map(({ item, y: sfiaY }) => (
                  <path
                    key={`${child.id}-${item.code}-link`}
                    className={`orthogonal-link fit-${item.fit}`}
                    d={elbowPath(childCenterX + middleWidth / 2, childY, sfiaCenterX - rightWidth / 2, sfiaY)}
                  />
                ))}
              </g>
            ))}
          </g>
        ))}

        {groups.map(({ group, children, y }) => (
          <g key={group.id}>
            <rect
              className="sfia-node group-node"
              x={groupCenterX - leftWidth / 2}
              y={y - nodeHeight / 2}
              width={leftWidth}
              height={nodeHeight}
              rx={nodeRadius}
            />
            <text className="sfia-node-title" x={groupCenterX} y={y + 5} textAnchor="middle">
              {group.name}
            </text>

            {children.map(({ child, sfiaNodes, y: childY }) => (
              <g key={child.id}>
                <rect
                  className="sfia-node child-node"
                  x={childCenterX - middleWidth / 2}
                  y={childY - nodeHeight / 2}
                  width={middleWidth}
                  height={nodeHeight}
                  rx={nodeRadius}
                />
                <text className="sfia-node-title" x={childCenterX} y={childY + 5} textAnchor="middle">
                  {child.name}
                </text>

                {sfiaNodes.map(({ item, y: sfiaY }) => {
                  const factor = mapping.sfiaFactors[item.code];
                  return (
                    <g key={`${child.id}-${item.code}`}>
                      <rect
                        className={`sfia-node factor-node fit-${item.fit}`}
                        x={sfiaCenterX - rightWidth / 2}
                        y={sfiaY - nodeHeight / 2}
                        width={rightWidth}
                        height={nodeHeight}
                        rx={nodeRadius}
                      />
                      <text className="sfia-node-title" x={sfiaCenterX} y={sfiaY - 1} textAnchor="middle">
                        {factor?.zhName ?? item.code}
                      </text>
                      <text className="sfia-node-subtitle" x={sfiaCenterX} y={sfiaY + 13} textAnchor="middle">
                        {item.code} / {item.fit}
                      </text>
                    </g>
                  );
                })}
              </g>
            ))}
          </g>
        ))}
      </svg>
    </div>
  );
}

function createTextSprite(text: string) {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d")!;
  const fontSize = 80;
  ctx.font = `${fontSize}px Arial`;
  const textWidth = ctx.measureText(text).width;
  canvas.width = textWidth + 40;
  canvas.height = fontSize + 40;

  ctx.font = `${fontSize}px Arial`;
  ctx.textBaseline = "top";
  ctx.fillStyle = "white";
  ctx.fillText(text, 20, 20);

  const texture = new THREE.CanvasTexture(canvas);
  texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;

  const material = new THREE.SpriteMaterial({ map: texture, transparent: true });
  const sprite = new THREE.Sprite(material);

  const scaleFactor = 0.1;
  sprite.scale.set(canvas.width * scaleFactor, canvas.height * scaleFactor, 1);
  sprite.position.set(0, 8, 6);

  return sprite;
}

function getNodeColor(level?: number) {
  if (level === 0) return "#f8fafc";
  if (level === 1) return "#38bdf8";
  if (level === 2) return "#22c55e";
  if (level === 3) return "#f59e0b";
  if (level === 4) return "#f97316";
  if (level === 5) return "#a855f7";
  return "#94a3b8";
}

function getScoreColor(score?: number | null) {
  if (typeof score !== "number" || Number.isNaN(score)) {
    return "#64748b";
  }

  if (score >= 8) return "#14b8a6";
  if (score >= 6.5) return "#22c55e";
  if (score >= 5) return "#eab308";
  if (score >= 3) return "#f97316";
  return "#ef4444";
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

function createWaterFillTexture(fillRatio: number, fillColor: string) {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;

  const ctx = canvas.getContext("2d")!;
  const center = canvas.width / 2;
  const radius = 112;
  const fillHeight = radius * 2 * fillRatio;
  const fillTop = center + radius - fillHeight;

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  ctx.beginPath();
  ctx.arc(center, center, radius, 0, Math.PI * 2);
  ctx.clip();

  ctx.fillStyle = "rgba(15, 23, 42, 0.72)";
  ctx.fillRect(center - radius, center - radius, radius * 2, radius * 2);

  ctx.fillStyle = fillColor;
  ctx.fillRect(center - radius, fillTop, radius * 2, fillHeight);

  ctx.restore();
  ctx.beginPath();
  ctx.arc(center, center, radius - 3, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(255, 255, 255, 0.55)";
  ctx.lineWidth = 8;
  ctx.stroke();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;

  return texture;
}

function SkillTree3D({ data }: { data: SkillGraph }) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const fgRef = useRef<any>(null);
  const [dimensions, setDimensions] = useState({ width: 0, height: 0 });

  useEffect(() => {
    if (!containerRef.current) {
      return;
    }

    const updateSize = () => {
      if (!containerRef.current) {
        return;
      }
      const rect = containerRef.current.getBoundingClientRect();
      setDimensions({
        width: Math.max(320, Math.floor(rect.width)),
        height: Math.max(320, Math.floor(rect.height)),
      });
    };

    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (fgRef.current) {
      fgRef.current.cameraPosition({ x: 0, y: 0, z: 220 }, { x: 0, y: 0, z: 0 }, 400);
    }
  }, [data.name, dimensions.width, dimensions.height]);

  return (
    <div ref={containerRef} className="graph-container">
      {dimensions.width > 0 && dimensions.height > 0 && (
        <ForceGraph3D
          key={`${data.name}-${dimensions.width}-${dimensions.height}`}
          ref={fgRef}
          width={dimensions.width}
          height={dimensions.height}
          graphData={data}
          nodeAutoColorBy="level"
          nodeThreeObject={(node: any) => {
            const score = typeof node.score === "number" ? node.score : 0;
            const fillRatio = getScoreRatio(node.score);
            const nodeColor =
              typeof node.score === "number"
                ? getScoreColor(node.score)
                : getNodeColor(node.level);
            const geometry = new THREE.SphereGeometry(7 + Math.min(score, 10) * 0.6, 32, 32);
            const material = new THREE.MeshStandardMaterial({
              color: nodeColor,
              transparent: true,
              opacity: typeof node.score === "number" ? 0.28 : 0.88,
              roughness: 0.72,
              metalness: 0.08,
            });
            const sphere = new THREE.Mesh(geometry, material);

            const group = new THREE.Group();
            group.add(sphere);

            if (typeof node.score === "number") {
              const fillMaterial = new THREE.SpriteMaterial({
                map: createWaterFillTexture(fillRatio, nodeColor),
                transparent: true,
                depthTest: false,
              });
              const fillSprite = new THREE.Sprite(fillMaterial);
              const spriteSize = 17 + Math.min(score, 10) * 1.1;
              fillSprite.scale.set(spriteSize, spriteSize, 1);
              fillSprite.renderOrder = 10;
              group.add(fillSprite);
            }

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
      )}
    </div>
  );
}

export default function App() {
  const [graphs, setGraphs] = useState<SkillGraph[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [activeTab, setActiveTab] = useState<"tree" | "standard" | "recommend" | "sfia">("tree");
  const [standardSelectedFields, setStandardSelectedFields] = useState<Record<string, number>>({});
  const [fieldStandardModes, setFieldStandardModes] = useState<Record<string, StandardMode>>({});
  const [fieldMinimumScores, setFieldMinimumScores] = useState<Record<string, number>>({});
  const [groupWeights, setGroupWeights] = useState<Record<string, number>>({});
  const [standardMode, setStandardMode] = useState<StandardMode>("median");
  const [minimumScore, setMinimumScore] = useState(5);
  const [expandedDepartments, setExpandedDepartments] = useState<Record<string, boolean>>({});
  const [expandedFieldGroups, setExpandedFieldGroups] = useState<Record<string, boolean>>({});
  const [sfiaMapping, setSfiaMapping] = useState<SfiaMapping | null>(null);
  const [errorMessage, setErrorMessage] = useState("");
  const [sfiaErrorMessage, setSfiaErrorMessage] = useState("");
  const sfiaScrollRef = useRef<HTMLDivElement | null>(null);
  const [sfiaGroupPositions, setSfiaGroupPositions] = useState<Record<string, number>>({});
  const [activeSfiaGroupId, setActiveSfiaGroupId] = useState("");
  const [modalGraph, setModalGraph] = useState<SkillGraph | null>(null);

  useEffect(() => {
    const fetchData = async () => {
      try {
        const response = await fetch('./api/dataFetch', { cache: "no-store" });
        if (!response.ok) {
          throw new Error('Failed to fetch data');
        }
        const result = await response.json();
        const nextGraphs = normalizeGraphs(result);
        setGraphs(nextGraphs);
        setActiveIndex(0);
        const firstDepartment = nextGraphs[0]?.department || "未分類";
        setExpandedDepartments(firstDepartment ? { [firstDepartment]: true } : {});
        setErrorMessage(nextGraphs.length ? "" : "skill_graph.json 沒有可顯示的樹資料");
      } catch (error) {
        console.error('Error fetching data:', error);
        setErrorMessage("資料讀取失敗，請確認 Data/skill_graph.json 格式正確");
      }
    };

    fetchData();
  }, []);

  useEffect(() => {
    const fetchSfiaMapping = async () => {
      try {
        setSfiaErrorMessage("");
        const response = await fetch('/api/sfiaMapping', { cache: "no-store" });
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }

        const result = await response.json();
        if (!result || !Array.isArray(result.trees) || !result.sfiaFactors) {
          throw new Error("資料缺少 trees 或 sfiaFactors");
        }
        setSfiaMapping(result);
        setSfiaErrorMessage("");
      } catch (error) {
        console.error('Error fetching SFIA mapping:', error);
        setSfiaMapping(null);
        setSfiaErrorMessage(
          `SFIA 對應資料讀取失敗：${error instanceof Error ? error.message : "未知錯誤"}`
        );
      }
    };

    fetchSfiaMapping();
  }, []);

  const activeGraph = graphs[activeIndex] ? cloneGraph(graphs[activeIndex]) : emptyGraph;
  const sfiaGraph = useMemo(() => buildSfiaGraph(sfiaMapping), [sfiaMapping]);

  const availableFields = useMemo(() => {
    const fieldNames = new Set<string>();
    graphs.forEach((graph) => {
      graph.nodes.forEach((node) => {
        if (typeof node.score === "number") {
          fieldNames.add(node.name);
        }
      });
    });

    return Array.from(fieldNames).sort((a, b) => a.localeCompare(b, "zh-Hant"));
  }, [graphs]);

  const departmentGroups = useMemo(() => {
    const groups: Record<string, { department: string; items: { graph: SkillGraph; index: number }[] }> = {};
    graphs.forEach((graph, index) => {
      const department = graph.department || "未分類";
      if (!groups[department]) {
        groups[department] = { department, items: [] };
      }
      groups[department].items.push({ graph, index });
    });

    return Object.values(groups).sort((a, b) => a.department.localeCompare(b.department, "zh-Hant"));
  }, [graphs]);

  const fieldGroups = useMemo(() => {
    if (!graphs.length) {
      return [];
    }

    const firstGraph = graphs[0];
    const groups = firstGraph.nodes
      .filter((node) => node.level === 1)
      .map((groupNode) => {
        const childIds = firstGraph.links
          .filter((link) => {
            const sourceId =
              typeof link.source === "object" && link.source !== null ? link.source.id : link.source;
            return sourceId === groupNode.id;
          })
          .map((link) =>
            typeof link.target === "object" && link.target !== null ? link.target.id : link.target
          );

        const fields = childIds
          .map((id) => firstGraph.nodes.find((node) => node.id === id))
          .filter((node): node is SkillNode => Boolean(node))
          .filter((node) => typeof node.score === "number")
          .map((node) => node.name);

        return {
          name: groupNode.name,
          fields,
        };
      })
      .filter((group) => group.fields.length > 0);

    return groups;
  }, [graphs]);

  const fieldToGroup = useMemo(() => {
    const map: Record<string, string> = {};
    fieldGroups.forEach((group) => {
      group.fields.forEach((fieldName) => {
        map[fieldName] = group.name;
      });
    });
    return map;
  }, [fieldGroups]);

  const sfiaExpansionWeights = useMemo(() => {
    const weights: Record<string, number> = {};
    sfiaMapping?.trees.forEach((group) => {
      group.children.forEach((child) => {
        weights[child.name] = Math.max(child.sfia.length, 1);
      });
    });
    return weights;
  }, [sfiaMapping]);

  useEffect(() => {
    if (!Object.keys(expandedFieldGroups).length && fieldGroups[0]) {
      setExpandedFieldGroups({ [fieldGroups[0].name]: true });
    }
  }, [expandedFieldGroups, fieldGroups]);

  useEffect(() => {
    if (!fieldGroups.length) {
      return;
    }

    setGroupWeights((current) => {
      const next = { ...current };
      fieldGroups.forEach((group) => {
        if (!next[group.name]) {
          next[group.name] = 5;
        }
      });
      return next;
    });
  }, [fieldGroups]);

  const fieldStats = useMemo(() => {
    const stats: Record<string, FieldStats> = {};

    availableFields.forEach((fieldName) => {
      const values = graphs
        .map((graph) => graph.nodes.find((node) => node.name === fieldName)?.score)
        .filter((score): score is number => typeof score === "number");
      const average = values.length
        ? values.reduce((total, score) => total + score, 0) / values.length
        : 0;

      stats[fieldName] = {
        name: fieldName,
        average,
        median: median(values),
        standardDeviation: standardDeviation(values, average),
      };
    });

    return stats;
  }, [availableFields, graphs]);

  const selectedFieldNames = useMemo(
    () => Object.keys(standardSelectedFields).filter((fieldName) => standardSelectedFields[fieldName] > 0),
    [standardSelectedFields]
  );

  const getSelectedThreshold = (stats: FieldStats) => {
    if (standardMode === "average") {
      return stats.average;
    }

    if (standardMode === "minimum") {
      return minimumScore;
    }

    return stats.median;
  };

  const getStandardLabel = (mode: StandardMode) =>
    mode === "average" ? "平均值" : mode === "minimum" ? "最低分" : "中位數";

  const standardLabel = getStandardLabel(standardMode);

  const rankedGraphs = useMemo<RankedGraph[]>(() => {
    return graphs
      .map((graph) => {
        const details = selectedFieldNames.map((fieldName) => {
          const stats = fieldStats[fieldName];
          const score =
            graph.nodes.find((node) => node.name === fieldName)?.score ?? null;
          const weight = 1;
          const medianMet = typeof score === "number" && score >= stats.median;
          const averageMet = typeof score === "number" && score >= stats.average;
          const minimumMet = typeof score === "number" && score >= minimumScore;
          const stdThreshold = stats.average + stats.standardDeviation;
          const stdMet = typeof score === "number" && score >= stdThreshold;
          const fieldMode = fieldStandardModes[fieldName] ?? standardMode;
          const selectedThreshold =
            fieldMode === "average"
              ? stats.average
              : fieldMode === "minimum"
              ? fieldMinimumScores[fieldName] ?? minimumScore
              : stats.median;
          const selectedStandardMet =
            typeof score === "number" && score >= selectedThreshold;
          const fieldPercent = selectedStandardMet ? 1 : 0;

          return {
            name: fieldName,
            score,
            weight,
            average: stats.average,
            median: stats.median,
            standardDeviation: stats.standardDeviation,
            averageMet,
            minimumMet,
            medianMet,
            stdMet,
            selectedStandardMet,
            selectedThreshold,
            fieldPercent,
          };
        });
        const totalWeight = details.reduce((total, detail) => total + detail.weight, 0);
        const weightedScore = details.reduce(
          (total, detail) => total + detail.fieldPercent * detail.weight,
          0
        );

        return {
          graph,
          matchPercent: totalWeight ? (weightedScore / totalWeight) * 100 : 0,
          weightedScore,
          totalWeight,
          details,
        };
      })
      .sort((a, b) => {
        if (b.matchPercent !== a.matchPercent) {
          return b.matchPercent - a.matchPercent;
        }
        return b.weightedScore - a.weightedScore;
      });
  }, [fieldMinimumScores, fieldStandardModes, fieldStats, graphs, minimumScore, selectedFieldNames, standardMode, standardSelectedFields]);

  const recommendationGraphs = useMemo<RecommendationGraph[]>(() => {
    return graphs
      .map((graph) => {
        const groupDetails = fieldGroups.map((group) => {
          let weightedScoreSum = 0;
          let expansionWeightSum = 0;

          group.fields.forEach((fieldName) => {
            const score = graph.nodes.find((node) => node.name === fieldName)?.score;
            if (typeof score !== "number") {
              return;
            }

            const expansionWeight = sfiaExpansionWeights[fieldName] ?? 1;
            weightedScoreSum += score * expansionWeight;
            expansionWeightSum += expansionWeight;
          });

          const score = expansionWeightSum ? weightedScoreSum / expansionWeightSum : 0;
          const weight = groupWeights[group.name] ?? 5;

          return {
            name: group.name,
            score,
            weight,
            weightedScore: score * weight,
          };
        });
        const totalWeight = groupDetails.reduce((total, detail) => total + detail.weight, 0);
        const weightedSum = groupDetails.reduce((total, detail) => total + detail.weightedScore, 0);

        return {
          graph,
          groupDetails,
          recommendationScore: totalWeight ? weightedSum / totalWeight : 0,
        };
      })
      .sort((a, b) => b.recommendationScore - a.recommendationScore);
  }, [fieldGroups, graphs, groupWeights, sfiaExpansionWeights]);

  const toggleStandardField = (fieldName: string) => {
    setStandardSelectedFields((current) => {
      if (current[fieldName]) {
        const next = { ...current };
        delete next[fieldName];
        setFieldStandardModes((modes) => {
          const nextModes = { ...modes };
          delete nextModes[fieldName];
          return nextModes;
        });
        setFieldMinimumScores((scores) => {
          const nextScores = { ...scores };
          delete nextScores[fieldName];
          return nextScores;
        });
        return next;
      }

      setFieldStandardModes((modes) => ({
        ...modes,
        [fieldName]: modes[fieldName] ?? standardMode,
      }));
      return {
        ...current,
        [fieldName]: 5,
      };
    });
  };

  const setFieldWeight = (fieldName: string, weight: number) => {
    setGroupWeights((current) => ({
      ...current,
      [fieldName]: weight,
    }));
  };

  const applyStandardModeToSelectedFields = (mode: StandardMode) => {
    setStandardMode(mode);
    setFieldStandardModes((current) => {
      const next = { ...current };
      selectedFieldNames.forEach((fieldName) => {
        next[fieldName] = mode;
      });
      return next;
    });

    if (mode === "minimum") {
      setFieldMinimumScores((current) => {
        const next = { ...current };
        selectedFieldNames.forEach((fieldName) => {
          next[fieldName] = minimumScore;
        });
        return next;
      });
    }
  };

  const setFieldStandardMode = (fieldName: string, mode: StandardMode) => {
    setFieldStandardModes((current) => ({
      ...current,
      [fieldName]: mode,
    }));
    if (mode === "minimum") {
      setFieldMinimumScores((current) => ({
        ...current,
        [fieldName]: current[fieldName] ?? minimumScore,
      }));
    }
  };

  const setFieldMinimumScore = (fieldName: string, score: number) => {
    setFieldMinimumScores((current) => ({
      ...current,
      [fieldName]: score,
    }));
  };

  const toggleDepartment = (department: string) => {
    setExpandedDepartments((current) => ({
      ...current,
      [department]: !current[department],
    }));
  };

  const toggleFieldGroup = (groupName: string) => {
    setExpandedFieldGroups((current) => ({
      ...current,
      [groupName]: !current[groupName],
    }));
  };

  const scrollToSfiaGroup = (groupId: string) => {
    setActiveSfiaGroupId(groupId);
    sfiaScrollRef.current?.scrollTo({
      top: sfiaGroupPositions[groupId] ?? 0,
      behavior: "smooth",
    });
  };

  const renderFieldGroupSelector = (
    title: string,
    selected: Record<string, number>,
    selectedCount: number,
    onToggle: (fieldName: string) => void
  ) => (
    <aside className="field-panel">
      <div className="panel-heading">
        <h2>{title}</h2>
        <span>{selectedCount} / {availableFields.length}</span>
      </div>
      <div className="field-list grouped-field-list">
        {fieldGroups.map((group) => (
          <div key={group.name} className="field-group">
            <button
              type="button"
              className="group-toggle"
              onClick={() => toggleFieldGroup(group.name)}
            >
              <span>{group.name}</span>
              <span>{expandedFieldGroups[group.name] ? "收合" : "展開"}</span>
            </button>
            {expandedFieldGroups[group.name] && (
              <div className="field-group-items">
                {group.fields.map((fieldName) => (
                  <label
                    key={fieldName}
                    className={selected[fieldName] ? "field-option checked" : "field-option"}
                  >
                    <div className="field-option-main">
                      <input
                        type="checkbox"
                        checked={Boolean(selected[fieldName])}
                        onChange={() => onToggle(fieldName)}
                      />
                      <span>{fieldName}</span>
                    </div>
                    {selected === standardSelectedFields && selected[fieldName] && (
                      <div className="field-standard-selector">
                        {(["median", "average", "minimum"] as StandardMode[]).map((mode) => (
                          <button
                            key={mode}
                            type="button"
                            className={
                              (fieldStandardModes[fieldName] ?? standardMode) === mode
                                ? "mini-standard-button active"
                                : "mini-standard-button"
                            }
                            onClick={(event) => {
                              event.preventDefault();
                              setFieldStandardMode(fieldName, mode);
                            }}
                          >
                            {getStandardLabel(mode)}
                          </button>
                        ))}
                        {(fieldStandardModes[fieldName] ?? standardMode) === "minimum" && (
                          <label className="field-minimum-control">
                            <span>最低分</span>
                            <input
                              className="field-minimum-input"
                              type="number"
                              min={0}
                              max={10}
                              step={0.1}
                              value={fieldMinimumScores[fieldName] ?? minimumScore}
                              onClick={(event) => event.stopPropagation()}
                              onChange={(event) =>
                                setFieldMinimumScore(fieldName, Number(event.target.value))
                              }
                            />
                          </label>
                        )}
                      </div>
                    )}
                  </label>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </aside>
  );

  return (
    <main className="app-shell">
      <header className="top-tabs">
        <button
          type="button"
          className={activeTab === "tree" ? "tab-button active" : "tab-button"}
          onClick={() => setActiveTab("tree")}
        >
          全部樹狀圖
        </button>
        <button
          type="button"
          className={activeTab === "standard" ? "tab-button active" : "tab-button"}
          onClick={() => setActiveTab("standard")}
        >
          通過標準
        </button>
        <button
          type="button"
          className={activeTab === "recommend" ? "tab-button active" : "tab-button"}
          onClick={() => setActiveTab("recommend")}
        >
          主管推薦
        </button>
        <button
          type="button"
          className={activeTab === "sfia" ? "tab-button active" : "tab-button"}
          onClick={() => setActiveTab("sfia")}
        >
          SFIA 潛力地圖
        </button>
      </header>

      {activeTab !== "sfia" && errorMessage ? (
        <div className="empty-state">{errorMessage}</div>
      ) : activeTab === "tree" ? (
        <section className="tree-page">
          {graphs.length > 1 && (
            <aside className="tree-selector" aria-label="選擇人員樹狀圖">
              {departmentGroups.map((departmentGroup) => (
                <div key={departmentGroup.department} className="department-group">
                  <button
                    type="button"
                    className="department-toggle"
                    onClick={() => toggleDepartment(departmentGroup.department)}
                  >
                    <span>{departmentGroup.department}</span>
                    <span>{departmentGroup.items.length}</span>
                  </button>
                  {expandedDepartments[departmentGroup.department] && (
                    <div className="department-people">
                      {departmentGroup.items.map(({ graph, index }) => (
                        <button
                          key={`${graph.name}-${index}`}
                          type="button"
                          onClick={() => setActiveIndex(index)}
                          className={activeIndex === index ? "person-button active" : "person-button"}
                        >
                          <span>{graph.name}</span>
                          <small>{graph.supervisorLevel} / {graph.nineBox}</small>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </aside>
          )}
          <div className="tree-stage">
            <SkillTree3D data={activeGraph} />
          </div>
        </section>
      ) : activeTab === "standard" ? (
        <section className="standard-page">
          {renderFieldGroupSelector(
            "選擇大類與細項",
            standardSelectedFields,
            selectedFieldNames.length,
            toggleStandardField
          )}

          <div className="ranking-panel">
            <div className="standard-controls">
              <button
                type="button"
                className={standardMode === "median" ? "standard-button active" : "standard-button"}
                onClick={() => applyStandardModeToSelectedFields("median")}
              >
                中位數
              </button>
              <button
                type="button"
                className={standardMode === "average" ? "standard-button active" : "standard-button"}
                onClick={() => applyStandardModeToSelectedFields("average")}
              >
                平均值
              </button>
              <button
                type="button"
                className={standardMode === "minimum" ? "standard-button active" : "standard-button"}
                onClick={() => applyStandardModeToSelectedFields("minimum")}
              >
                最低分
              </button>
              {standardMode === "minimum" && (
                <label className="minimum-control">
                  <span>最低分</span>
                  <input
                    type="number"
                    min={0}
                    max={10}
                    step={0.1}
                    value={minimumScore}
                    onChange={(event) => setMinimumScore(Number(event.target.value))}
                  />
                </label>
              )}
            </div>

            <div className="ranking-header">
              <div>
                <h1>通過標準檢查</h1>
                <p>先選通過標準，再從左側選項目。卡片只呈現選到的項目分數與通過比例。</p>
              </div>
              <div className="ranking-summary">
                <strong>{rankedGraphs.length}</strong>
                <span>位人員</span>
              </div>
            </div>

            {selectedFieldNames.length === 0 ? (
              <div className="empty-card">請先從左側選擇要比較的欄位。</div>
            ) : (
              <div className="ranking-list">
                {rankedGraphs.map((item, index) => (
                  <article
                    key={`${item.graph.name}-${index}`}
                    className="rank-card clickable-card"
                    onClick={() => setModalGraph(cloneGraph(item.graph))}
                  >
                    <div className="rank-card-main">
                      <div className="rank-number">#{index + 1}</div>
                      <div>
                        <h3>{item.graph.name}</h3>
                        <div className="detail-grid">
                          {item.details.map((detail) => (
                            <div key={detail.name} className="detail-row compact-detail-row">
                              <span
                                className={
                                  detail.selectedStandardMet
                                    ? "pass-dot passed"
                                    : "pass-dot failed"
                                }
                                aria-label={detail.selectedStandardMet ? "通過" : "未通過"}
                              />
                              <span className="detail-name">{detail.name}</span>
                              <span>
                                目前分數: {detail.score ?? "-"} / {getStandardLabel(fieldStandardModes[detail.name] ?? standardMode)} {formatNumber(detail.selectedThreshold)}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                    <div className="percent-box">
                      <strong>{item.matchPercent.toFixed(0)}%</strong>
                      <span>符合</span>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        </section>
      ) : activeTab === "recommend" ? (
        <section className="recommend-page">
          <aside className="weight-sidebar recommendation-sidebar">
            <div className="panel-heading">
              <h2>大領域權重</h2>
              <span>1-10</span>
            </div>
            <div className="weight-list">
              {fieldGroups.map((group) => (
                <label key={group.name} className="weight-control">
                  <span>{group.name}</span>
                  <div>
                    <input
                      type="range"
                      min={1}
                      max={10}
                      step={1}
                      value={groupWeights[group.name] ?? 5}
                      onChange={(event) => setFieldWeight(group.name, Number(event.target.value))}
                    />
                    <output>{groupWeights[group.name] ?? 5}</output>
                  </div>
                </label>
              ))}
            </div>
            <div className="formula-panel">
              <h3>算法</h3>
              <p>細項係數 = 該細項對應的 SFIA 項目數，沒有對應時用 1。</p>
              <p>大項分數 = sum(細項分數 × 細項係數) / sum(細項係數)。</p>
              <p>推薦分數 = sum(大項分數 × 主管權重) / sum(主管權重)。</p>
            </div>
          </aside>

          <div className="ranking-panel">
            <div className="ranking-header">
              <div>
                <h1>主管推薦排序</h1>
                <p>依主管看重的大領域權重排序。大項分數會先用 SFIA 拆分係數整合細項，再進入推薦分數。</p>
              </div>
              <div className="ranking-summary">
                <strong>{recommendationGraphs.length}</strong>
                <span>位人員</span>
              </div>
            </div>

            <div className="ranking-list">
              {recommendationGraphs.map((item, index) => (
                <article
                  key={`${item.graph.name}-${index}`}
                  className="rank-card clickable-card"
                  onClick={() => setModalGraph(cloneGraph(item.graph))}
                >
                  <div className="rank-card-main">
                    <div className="rank-number">#{index + 1}</div>
                    <div>
                      <h3>{item.graph.name}</h3>
                      <div className="detail-grid">
                        {item.groupDetails.map((detail) => (
                          <div key={detail.name} className="detail-row compact-detail-row">
                            <span className="detail-name">{detail.name}</span>
                            <span>大項分數 {formatNumber(detail.score)}</span>
                            <span>權重 {detail.weight}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                  <div className="percent-box">
                    <strong>{formatNumber(item.recommendationScore)}</strong>
                    <span>推薦分數</span>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>
      ) : (
        <section className="sfia-page">
          <aside className="sfia-info-panel sfia-nav-panel">
            <div className="panel-heading">
              <h2>母節點</h2>
              <span>{sfiaMapping?.version ?? "-"}</span>
            </div>
            {sfiaErrorMessage ? (
              <p className="muted-text">{sfiaErrorMessage}</p>
            ) : (
              <>
                <p className="muted-text">
                  點擊大項會跳到右側潛力地圖中的對應節點。
                </p>
                <div className="sfia-parent-nav">
                  {sfiaMapping &&
                    sfiaMapping.trees.map((group) => (
                      <button
                        key={group.id}
                        type="button"
                        className={
                          activeSfiaGroupId === group.id
                            ? "sfia-parent-button active"
                            : "sfia-parent-button"
                        }
                        onClick={() => scrollToSfiaGroup(group.id)}
                      >
                        <span>{group.name}</span>
                        <small>{group.children.length} 個細項</small>
                      </button>
                    ))}
                </div>
              </>
            )}
          </aside>
          <div className="sfia-tree-stage">
            {sfiaErrorMessage ? (
              <div className="empty-state">{sfiaErrorMessage}</div>
            ) : sfiaMapping ? (
              <SfiaOrthogonalTree
                mapping={sfiaMapping}
                scrollRef={sfiaScrollRef}
                onGroupPositions={setSfiaGroupPositions}
              />
            ) : (
              <div className="empty-state">SFIA 對應資料載入中</div>
            )}
          </div>
        </section>
      )}

      {modalGraph && (
        <div className="tree-modal-backdrop" role="dialog" aria-modal="true">
          <div className="tree-modal">
            <button
              type="button"
              className="tree-modal-close"
              onClick={() => setModalGraph(null)}
              aria-label="關閉技能樹視窗"
            >
              ×
            </button>
            <div className="tree-modal-header">
              <h2>{modalGraph.name}</h2>
              <span>{modalGraph.department || "未分類"} / {modalGraph.supervisorLevel || "-"}</span>
            </div>
            <div className="tree-modal-stage">
              <SkillTree3D data={modalGraph} />
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
