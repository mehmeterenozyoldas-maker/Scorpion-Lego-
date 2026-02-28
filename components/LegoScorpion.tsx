import React, { useEffect, useRef, useState } from 'react';
import p5 from 'p5';
import {
  Bone,
  twoPassFabrik,
  vectorAdd,
  scalarMultiply,
  vectorSubtract,
  vectorMagnitude,
  eulerAngles,
  vectorNormalize,
  Vector3
} from '../utils/vectorMath';

const QUESTS = [
  { id: 0, text: "Clear the Path: Smash 5 Rocks", type: 'rock', count: 5 },
  { id: 1, text: "Looting: Collect 3 Chests", type: 'chest', count: 3 },
  { id: 2, text: "Deforestation: Destroy 4 Cacti", type: 'cactus', count: 4 },
  { id: 3, text: "Hazard Pay: Explode 3 Barrels", type: 'barrel', count: 3 },
  { id: 4, text: "Vandalism: Topple 2 Ruins", type: 'ruin', count: 2 },
  { id: 5, text: "Clean Sweep: Destroy 5 Tumbleweeds", type: 'tumbleweed', count: 5 },
  { id: 6, text: "Mission Complete. Free Play Mode.", type: 'none', count: 999 }
];

const LegoScorpion: React.FC = () => {
  const sketchRef = useRef<HTMLDivElement>(null);
  const p5Instance = useRef<p5 | null>(null);

  // Configuration State
  const [baseColor, setBaseColor] = useState('#D97706'); // Lego Yellow/Amber
  const [accentColor, setAccentColor] = useState('#1F2937'); // Dark Grey
  
  // Quest State
  const [questIndex, setQuestIndex] = useState(0);
  const [questProgress, setQuestProgress] = useState(0);
  const [notification, setNotification] = useState<string | null>(null);

  // Refs for p5 communication
  const colorsRef = useRef({ base: baseColor, accent: accentColor });
  const questRef = useRef({ index: 0, progress: 0 });
  
  useEffect(() => {
    colorsRef.current = { base: baseColor, accent: accentColor };
  }, [baseColor, accentColor]);

  useEffect(() => {
    if (!sketchRef.current) return;

    const sketch = (p: p5) => {
      // --- TYPES ---
      interface WorldObj {
        id: number;
        type: 'cactus' | 'rock' | 'ruin' | 'palm' | 'skull' | 'barrel' | 'chest' | 'tumbleweed' | 'technic_pin' | 'small_wall' | 'arch' | 'brick_cluster';
        x: number;
        y: number; // stores height value h (surface is at -h)
        z: number;
        vx?: number; // Velocity for moving objects
        vz?: number;
        vy?: number; // Added vertical velocity for tumbleweeds in vortices
        rot: number;
        scale: number;
        active: boolean;
        seed: number;
        variant: number; 
      }

      interface Particle {
        type: 'dust' | 'debris' | 'venom' | 'fire' | 'gold';
        x: number;
        y: number;
        z: number;
        vx: number;
        vy: number;
        vz: number;
        rx?: number; // rotation
        ry?: number;
        rz?: number;
        rvx?: number; // rotation velocity
        rvy?: number;
        rvz?: number;
        life: number;
        color: string;
        size: number;
        shape?: 'box' | 'cylinder'; // for debris
      }

      interface DustDevil {
        x: number;
        z: number;
        angle: number;
        size: number;
      }

      interface Cloud {
        x: number;
        y: number;
        z: number;
        scale: number;
      }

      // --- STATE ---
      let rig = {
        tailBase: [0, 0, 0] as Vector3,
        segments: [
          { len: 50, dir: [0, -1, 0] as Vector3 },
          { len: 45, dir: [0, -1, 0] as Vector3 },
          { len: 40, dir: [0, -1, 0] as Vector3 },
          { len: 35, dir: [0, -1, 0] as Vector3 },
          { len: 30, dir: [0, -1, 0] as Vector3 }, 
        ]
      };

      let bodyChain: Bone[] = rig.segments.map(s => ({
        direction: vectorNormalize(s.dir),
        length: s.len
      }));

      let worldPos = { x: 0, z: 0 };
      let heading = 0;
      let walkCycle = 0;
      let movementIntensity = 0; // 0 to 1 smooth transition
      let shakeIntensity = 0;
      
      // Animation State
      let smoothArmAngle = Math.PI / 6;
      let smoothClawOpen = 0.2;
      let currentHeight = 35;
      
      // IK State
      let currentTailTarget: Vector3 = [0, -150, 100];
      let tailAnchor: Vector3 = [0, 0, -40]; 

      const worldObjects: WorldObj[] = [];
      const particles: Particle[] = [];
      const dustDevils: DustDevil[] = [];
      const clouds: Cloud[] = [];
      
      const WORLD_SIZE = 4000;
      const CHUNK_SIZE = 100;
      const RENDER_DIST = 1400;

      // --- TERRAIN LOGIC ---
      
      const getTerrainHeight = (x: number, z: number) => {
        const distFromCenter = Math.sqrt(x*x + z*z);
        let flattenFactor = Math.min(1, Math.max(0, (distFromCenter - 300) / 200));
        
        const scale = 0.002;
        const n = p.noise(x * scale, z * scale);
        
        let h = 0;
        if (n > 0.60) {
           h = (n - 0.60) * 600;
           h = Math.floor(h / 20) * 20; 
        } else if (n < 0.25) {
            h = (n - 0.25) * 80; 
        } else {
           h = (n - 0.3) * 100;
        }
        
        return Math.max(-40, h) * flattenFactor;
      };

      const generateWorld = () => {
        worldObjects.length = 0;
        clouds.length = 0;

        // Major Landmarks
        for (let i = 0; i < 200; i++) {
          const typeRoll = p.random();
          let type: WorldObj['type'] = 'rock';
          
          if (typeRoll > 0.98) type = 'chest';
          else if (typeRoll > 0.95) type = 'barrel';
          else if (typeRoll > 0.92) type = 'tumbleweed';
          else if (typeRoll > 0.88) type = 'ruin';
          else if (typeRoll > 0.80) type = 'palm';
          else if (typeRoll > 0.60) type = 'cactus';
          else if (typeRoll > 0.55) type = 'skull';

          let x = p.random(-WORLD_SIZE/2, WORLD_SIZE/2);
          let z = p.random(-WORLD_SIZE/2, WORLD_SIZE/2);
          
          if (p.dist(x, z, 0, 0) < 400) continue; 

          const h = getTerrainHeight(x, z);
          // Tumbleweeds can be on any surface, others need solid ground
          if (h < 5 && type !== 'tumbleweed') continue; 

          worldObjects.push({
            id: i,
            type,
            x,
            y: -h,
            z,
            vx: 0,
            vz: 0,
            vy: 0, 
            rot: p.random(p.TWO_PI),
            scale: type === 'tumbleweed' ? p.random(0.8, 1.2) : p.random(0.8, 1.5),
            active: true,
            seed: p.random(1000),
            variant: p.random([0, 1, 2])
          });
        }

        // Small Details Scatter (Technic pins, bricks, small walls)
        let detailCount = 150;
        let startId = 200;
        for (let i = 0; i < detailCount; i++) {
             const typeRoll = p.random();
             let type: WorldObj['type'] = 'brick_cluster';
             if (typeRoll > 0.8) type = 'technic_pin';
             else if (typeRoll > 0.6) type = 'small_wall';
             else if (typeRoll > 0.5) type = 'arch';

             let x = p.random(-WORLD_SIZE/2, WORLD_SIZE/2);
             let z = p.random(-WORLD_SIZE/2, WORLD_SIZE/2);
             if (p.dist(x, z, 0, 0) < 300) continue;
             
             const h = getTerrainHeight(x, z);
             if (h < 5) continue; // Only on land

             worldObjects.push({
                id: startId + i,
                type,
                x,
                y: -h,
                z,
                rot: p.random(p.TWO_PI),
                scale: p.random(0.7, 1.0),
                active: true,
                seed: p.random(1000),
                variant: Math.floor(p.random(4))
             });
        }

        for(let i=0; i<3; i++) {
            dustDevils.push({
                x: p.random(-1000, 1000),
                z: p.random(-1000, 1000),
                angle: p.random(p.TWO_PI),
                size: p.random(80, 150)
            });
        }

        for (let i=0; i<20; i++) {
            clouds.push({
                x: p.random(-2000, 2000),
                y: p.random(-600, -900),
                z: p.random(-2000, 2000),
                scale: p.random(2, 5)
            });
        }
      };

      p.setup = () => {
        const canvas = p.createCanvas(p.windowWidth, p.windowHeight, p.WEBGL);
        canvas.parent(sketchRef.current!);
        p.smooth();
        p.noiseSeed(99);
        generateWorld();
      };

      p.windowResized = () => {
        p.resizeCanvas(p.windowWidth, p.windowHeight);
      };

      // --- HELPER: QUEST UPDATE ---
      const checkQuestProgress = (type: string) => {
         const currentQ = QUESTS[questRef.current.index];
         if (!currentQ || currentQ.id >= QUESTS.length - 1) return;

         if (currentQ.type === type) {
            questRef.current.progress += 1;
            setQuestProgress(questRef.current.progress);

            if (questRef.current.progress >= currentQ.count) {
                // Quest Complete!
                setNotification(`COMPLETED: ${currentQ.text.split(':')[0]}`);
                setTimeout(() => setNotification(null), 3000);
                
                // Advance
                questRef.current.index += 1;
                questRef.current.progress = 0;
                setQuestIndex(questRef.current.index);
                setQuestProgress(0);
            }
         }
      };

      // --- ADVANCED LEGO RENDERING ---

      const applyPlasticMaterial = (colorStr: string) => {
        p.fill(colorStr);
        p.specularMaterial(255); 
        p.shininess(40); 
      };

      const drawStud = (x: number, y: number, z: number, color: string) => {
        p.push();
        p.translate(x, y, z);
        p.rotateX(p.PI / 2);
        p.cylinder(3, 2, 8); 
        p.pop();
      };

      const drawLegoBlock = (w: number, h: number, d: number, color: string, type: 'brick' | 'plate' | 'tile' = 'brick', detail: boolean = true) => {
        p.push();
        applyPlasticMaterial(color);
        p.noStroke();
        p.box(w, h, d);
        
        p.stroke(0, 30);
        p.strokeWeight(0.5);
        p.box(w, h, d);
        p.noStroke();

        if (type !== 'tile' && detail) {
          const studSpacing = 16; 
          const rows = Math.floor((d - 4) / studSpacing);
          const cols = Math.floor((w - 4) / studSpacing);
          
          if (rows * cols < 40) { 
            const yTop = -h/2 - 1; 
            for(let r = 0; r <= rows; r++) {
                for(let c = 0; c <= cols; c++) {
                    const xOff = -(cols * studSpacing) / 2 + (c * studSpacing);
                    const zOff = -(rows * studSpacing) / 2 + (r * studSpacing);
                    drawStud(xOff, yTop, zOff, color);
                }
            }
          }
        }
        p.pop();
      };

      const drawRoundBrick = (r: number, h: number, color: string) => {
        p.push();
        applyPlasticMaterial(color);
        p.cylinder(r, h, 16);
        p.translate(0, -h/2 - 1, 0);
        p.cylinder(r * 0.6, 2, 10);
        p.pop();
      };

      const drawPin = () => {
        p.push();
        applyPlasticMaterial('#2563EB'); 
        p.rotateX(p.PI/2);
        p.cylinder(3, 12, 8);
        p.pop();
      };

      const drawTechnicBeam = (len: number, color: string) => {
        const w = 10;
        const h = 10;
        p.push();
        applyPlasticMaterial(color);
        p.box(w, len - 10, h);
        
        p.push();
        p.translate(0, -len/2 + 5, 0);
        p.rotateX(p.PI/2);
        p.cylinder(5, 10, 12);
        p.pop();

        p.push();
        p.translate(0, len/2 - 5, 0);
        p.rotateX(p.PI/2);
        p.cylinder(5, 10, 12);
        p.pop();
        
        p.fill(30); 
        const holes = Math.floor(len / 15);
        for(let i = 0; i < holes; i++) {
            let yPos = -len/2 + 10 + i * 15;
            p.push();
            p.translate(w/2 + 0.1, yPos, 0);
            p.rotateZ(p.PI/2);
            p.circle(0, 0, 6);
            p.pop();
            p.push();
            p.translate(-w/2 - 0.1, yPos, 0);
            p.rotateZ(p.PI/2);
            p.circle(0, 0, 6);
            p.pop();
        }
        p.pop();
      };

      const drawCloud = (c: Cloud) => {
         p.push();
         p.translate(c.x, c.y, c.z);
         p.scale(c.scale);
         p.noStroke();
         p.fill(255, 255, 255, 200);
         p.sphere(30, 8, 8);
         p.translate(40, 0, 0); p.sphere(25, 8, 8);
         p.translate(-20, 10, 20); p.sphere(20, 8, 8);
         p.pop();
      };

      // --- OBJECTS ---

      const drawCactus = (obj: WorldObj, dist: number) => {
          const time = p.millis() * 0.001;
          const globalWind = (p.noise(time * 0.5) - 0.5) * 0.8; 
          const localWind = p.noise(time * 2.0, obj.x * 0.01, obj.z * 0.01) * 0.3;
          const sway = Math.sin(time + obj.x * 0.05) * 0.05 + globalWind + localWind;

          p.push();
          p.rotateZ(sway);
          
          const segments = 4;
          for(let i=0; i<segments; i++) {
             p.translate(0, -10, 0);
             // Gentle flex along the stalk
             p.rotateZ(sway * 0.1 * i);
             drawRoundBrick(10 * obj.scale, 20, '#15803d');
             p.translate(0, -10, 0);
          }
          
          if (obj.seed > 400) {
             p.push();
             p.translate(10, 20, 0);
             p.rotateZ(-p.PI/2 + sway * 0.5);
             drawRoundBrick(8 * obj.scale, 15, '#15803d');
             p.translate(0, -15, 0);
             p.rotateZ(p.PI/2);
             drawRoundBrick(8 * obj.scale, 20, '#15803d');
             p.pop();
          }
          p.pop();
      };

      const drawRock = (obj: WorldObj, dist: number) => {
          p.push();
          const layers = 3;
          for(let i=0; i<layers; i++) {
              let s = obj.scale * (1 - i*0.2);
              p.translate(0, -5, 0);
              drawLegoBlock(30*s, 10, 30*s, '#78716c', 'plate', dist < 600);
          }
          p.pop();
      };

      const drawRuin = (obj: WorldObj, dist: number) => {
          const h = 100 * obj.scale;
          drawLegoBlock(20, h, 20, '#e5e5e5', 'brick', dist < 800);
          if (obj.seed > 500) {
              p.push();
              p.translate(35, -h/2, 0);
              drawLegoBlock(50, 10, 20, '#e5e5e5', 'plate', dist < 800);
              p.translate(35, h/2, 0);
              drawLegoBlock(20, h/3, 20, '#e5e5e5', 'brick', dist < 800);
              p.pop();
          }
      };

      const drawPalm = (obj: WorldObj, dist: number) => {
          const time = p.millis() * 0.001;
          const globalWind = (p.noise(time * 0.4) - 0.5) * 1.0; 
          const gust = p.noise(time * 3.0, obj.z * 0.02) * 0.4;
          
          const segs = 6;
          for(let i=0; i<segs; i++) {
              p.translate(0, -12, 0);
              // Cumulative sway for trunk
              const trunkSway = Math.sin(obj.seed*0.1 + i*0.5 + time) * 0.05 + (globalWind + gust) * 0.1;
              p.rotateZ(trunkSway);
              drawRoundBrick(10, 24, '#78350f');
          }
          p.translate(0, -12, 0);
          for(let i=0; i<5; i++) {
              p.push();
              p.rotateY((p.TWO_PI/5)*i);
              // Leaves flap in wind
              const leafFlap = Math.sin(time * 4 + i) * 0.1 + (globalWind + gust) * 0.5;
              p.rotateZ(p.PI/3 + leafFlap);
              drawLegoBlock(40, 4, 15, '#4d7c0f', 'plate', false);
              p.translate(30, 0, 0);
              p.rotateZ(p.PI/6 + leafFlap * 0.5);
              drawLegoBlock(30, 4, 10, '#4d7c0f', 'plate', false);
              p.pop();
          }
      };

      const drawBarrel = (obj: WorldObj) => {
          // Explosive Red Barrel
          p.push();
          p.translate(0, -15, 0);
          drawRoundBrick(12 * obj.scale, 30, '#dc2626');
          p.translate(0, -16, 0);
          // Hazard top
          p.fill('#facc15');
          p.cylinder(12 * obj.scale, 2);
          p.fill(0);
          p.translate(0, -1, 0);
          p.rotateX(p.PI/2);
          p.textSize(10);
          p.textAlign(p.CENTER, p.CENTER);
          p.text("!", 0, 0);
          p.pop();
      };

      const drawChest = (obj: WorldObj) => {
          p.push();
          p.translate(0, -10, 0);
          drawLegoBlock(25, 15, 15, '#78350f', 'brick', false); // Wood box
          p.translate(0, -8, 0);
          drawLegoBlock(27, 2, 17, '#fbbf24', 'plate', false); // Gold lid
          p.translate(0, -2, 0);
          drawStud(0, 0, 0, '#fbbf24');
          p.pop();
      };

      const drawTumbleweed = (obj: WorldObj) => {
         p.push();
         // Rolling animation based on velocity
         const speed = vectorMagnitude([obj.vx || 0, 0, obj.vz || 0]);
         obj.rot += speed * 0.1;
         
         // Move it above ground center
         p.translate(0, -15, 0);
         p.rotateX(obj.rot);
         p.rotateZ(obj.rot * 0.5);
         
         p.stroke('#78350f');
         p.strokeWeight(3);
         p.noFill();
         const s = 15 * obj.scale;
         p.box(s);
         p.rotateY(p.PI/4);
         p.box(s);
         p.rotateZ(p.PI/4);
         p.box(s);
         p.pop();
      };
      
      const drawTechnicPinDebris = (obj: WorldObj) => {
          p.push();
          p.translate(0, -2, 0); // Lying on ground
          p.rotateX(p.PI/2);
          p.rotateZ(obj.rot);
          applyPlasticMaterial(obj.variant === 0 ? '#2563EB' : '#1F2937'); // Blue or Black
          p.cylinder(4 * obj.scale, 15 * obj.scale);
          p.pop();
      };

      const drawSmallWall = (obj: WorldObj, dist: number) => {
          p.push();
          const color = obj.variant === 0 ? '#A8A29E' : '#E5E5E5';
          const w = 25 * obj.scale;
          const h = 10 * obj.scale;
          const d = 10 * obj.scale;
          
          p.translate(0, -h/2, 0);
          drawLegoBlock(w, h, d, color, 'brick', dist < 500);
          
          // Second layer, maybe offset or missing
          if (obj.seed > 300) {
              p.translate(5, -h, 0);
               drawLegoBlock(w*0.6, h, d, color, 'brick', dist < 500);
          }
          p.pop();
      };
      
      const drawArch = (obj: WorldObj, dist: number) => {
         p.push();
         const color = '#E5E5E5';
         const h = 20 * obj.scale;
         const w = 10 * obj.scale;
         
         // Left Pillar
         p.translate(-15 * obj.scale, -h/2, 0);
         drawLegoBlock(w, h, w, color, 'brick', dist < 500);
         
         // Right Pillar
         p.translate(30 * obj.scale, 0, 0);
         drawLegoBlock(w, h, w, color, 'brick', dist < 500);
         
         // Top
         p.translate(7.5 * obj.scale, -h/2 - 5 * obj.scale, 0);
         drawLegoBlock(40 * obj.scale, 10 * obj.scale, w, color, 'brick', dist < 500);
         p.pop();
      };

      const drawBrickCluster = (obj: WorldObj) => {
          p.push();
          const colors = ['#EF4444', '#3B82F6', '#F59E0B', '#10B981'];
          const color = colors[Math.floor(obj.seed) % 4];
          p.translate(0, -5, 0);
          drawLegoBlock(15, 10, 10, color, 'brick', false);
          
          if (obj.seed > 500) {
              p.translate(10, 0, 5);
              p.rotateY(0.5);
              drawLegoBlock(10, 8, 10, '#ffffff', 'brick', false);
          }
          p.pop();
      };

      const updateDustDevils = () => {
          dustDevils.forEach(dd => {
              // Movement
              dd.x += Math.cos(dd.angle) * 3;
              dd.z += Math.sin(dd.angle) * 3;
              dd.angle += p.random(-0.1, 0.1);

              // Bounce off boundaries
              if(p.dist(dd.x, dd.z, 0, 0) > 1800) dd.angle += p.PI;

              // Spawn Swirling Dust
              const spawnCount = 2; 
              for(let i=0; i<spawnCount; i++) {
                  const th = p.millis() * 0.005 + i;
                  const r = p.random(10, 40);
                  const px = dd.x + Math.cos(th)*r;
                  const pz = dd.z + Math.sin(th)*r;
                  const h = getTerrainHeight(px, pz);
                  
                  particles.push({
                      type: 'dust',
                      x: px, y: -h - 5, z: pz,
                      vx: Math.cos(th + p.PI/2) * 8 + p.random(-2,2), // Tangential velocity
                      vy: -5 - p.random(3), // Upward velocity
                      vz: Math.sin(th + p.PI/2) * 8 + p.random(-2,2),
                      life: p.random(1.0, 2.5),
                      color: '#eab308',
                      size: p.random(4, 12)
                  });
              }
          });
      };

      const updateParticles = () => {
         for(let i=particles.length-1; i>=0; i--) {
             let pt = particles[i];
             
             // Gravity / Movement
             if (pt.type === 'debris' || pt.type === 'gold') {
                 pt.vy += 1.5; 
             } else if (pt.type === 'fire') {
                 pt.vy -= 1.0; 
             } else if (pt.type === 'venom') {
                 pt.vy += 1.0;
             } else if (pt.type === 'dust') {
                 pt.vy *= 0.95; // Drag
                 pt.vx *= 0.95;
                 pt.vz *= 0.95;
             }

             // --- DUST DEVIL PHYSICS ---
             // Apply vortex force to particles (dust, debris, small stuff)
             if (pt.type === 'dust' || pt.type === 'debris') {
                 dustDevils.forEach(dd => {
                     const dx = pt.x - dd.x;
                     const dz = pt.z - dd.z;
                     const dist = Math.sqrt(dx*dx + dz*dz);
                     if (dist < dd.size) {
                         const angle = Math.atan2(dz, dx);
                         
                         // Suction Force (inward)
                         pt.vx -= Math.cos(angle) * 2.0;
                         pt.vz -= Math.sin(angle) * 2.0;

                         // Tangential Force (swirl)
                         pt.vx += Math.cos(angle + p.PI/2) * 3.0;
                         pt.vz += Math.sin(angle + p.PI/2) * 3.0;

                         // Lift Force
                         pt.vy -= 1.5;
                         
                         // Keep 'dust' alive longer if stuck in vortex
                         if(pt.type === 'dust') pt.life = Math.min(pt.life + 0.05, 2.0);
                     }
                 });
             }

             pt.x += pt.vx; 
             pt.y += pt.vy; 
             pt.z += pt.vz;

             if (pt.type === 'debris' || pt.type === 'gold') {
                 // Debris/Gold rotation
                 pt.rx = (pt.rx || 0) + (pt.rvx || 0);
                 pt.ry = (pt.ry || 0) + (pt.rvy || 0);
                 pt.rz = (pt.rz || 0) + (pt.rvz || 0);
                 
                 // Interactive Push
                 const distToScorp = p.dist(pt.x, pt.z, worldPos.x, worldPos.z);
                 if (distToScorp < 50 && pt.y > -80) { 
                     const dx = pt.x - worldPos.x;
                     const dz = pt.z - worldPos.z;
                     const angle = Math.atan2(dz, dx);
                     const pushForce = (50 - distToScorp) * 0.05 * (movementIntensity > 0.1 ? 1.5 : 0.5);
                     pt.vx += Math.cos(angle) * pushForce;
                     pt.vz += Math.sin(angle) * pushForce;
                     if (movementIntensity > 0.5) pt.vy -= 1;
                 }
                 
                 // Ground Collision
                 const h = getTerrainHeight(pt.x, pt.z);
                 const groundY = -h; 
                 if (pt.y > groundY - pt.size/2) {
                     pt.y = groundY - pt.size/2;
                     pt.vy *= -0.6; 
                     pt.vx *= 0.8; 
                     pt.vz *= 0.8;
                     if (Math.abs(pt.vy) > 5 && pt.type === 'debris') shakeIntensity += 0.5;
                 }
                 pt.life -= 0.01;
             } else if (pt.type === 'venom') {
                 const h = getTerrainHeight(pt.x, pt.z);
                 const groundY = -h;
                 if (pt.y > groundY) {
                     pt.y = groundY;
                     pt.vy = 0; pt.vx = 0; pt.vz = 0; 
                 }
                 pt.life -= 0.03;
             } else if (pt.type === 'fire') {
                 pt.life -= 0.04;
                 pt.size *= 0.95;
             } else {
                 // Dust
                 pt.life -= 0.015;
             }

             if (pt.life <= 0) particles.splice(i, 1);
             else {
                 p.push();
                 p.translate(pt.x, pt.y, pt.z);
                 if (pt.type === 'debris') {
                     p.rotateX(pt.rx || 0);
                     p.rotateY(pt.ry || 0);
                     p.rotateZ(pt.rz || 0);
                     if (pt.shape === 'cylinder') {
                         drawRoundBrick(pt.size, pt.size*1.5, pt.color);
                     } else {
                         drawLegoBlock(pt.size*2, pt.size, pt.size*2, pt.color, 'brick', false);
                     }
                 } else if (pt.type === 'gold') {
                     p.rotateX(pt.rx || 0);
                     p.rotateY(pt.ry || 0);
                     p.specularMaterial(255);
                     p.shininess(200);
                     p.fill('#fcd34d');
                     p.cylinder(pt.size, pt.size/2); 
                 } else if (pt.type === 'venom') {
                     p.noStroke();
                     p.fill(0, 255, 0);
                     p.emissiveMaterial(0, 255, 0);
                     p.sphere(pt.size);
                 } else if (pt.type === 'fire') {
                     p.noStroke();
                     p.fill(255, p.random(100, 200), 0, 200);
                     p.emissiveMaterial(255, 100, 0);
                     p.sphere(pt.size);
                 } else {
                     p.noStroke();
                     applyPlasticMaterial(pt.color);
                     p.box(pt.size * pt.life);
                 }
                 p.pop();
             }
         }
      };

      // --- MAIN DRAW ---

      p.draw = () => {
        p.background('#87CEEB'); 
        p.orbitControl();
        
        // --- ACTION CONTROLS ---
        const isDefending = p.keyIsDown(86); // V
        const isAttacking = p.keyIsDown(88); // X

        // --- SHAKE LOGIC ---
        if (isAttacking) shakeIntensity = 3;
        if (shakeIntensity > 0) {
            const rx = p.random(-shakeIntensity, shakeIntensity);
            const ry = p.random(-shakeIntensity, shakeIntensity);
            const rz = p.random(-shakeIntensity, shakeIntensity);
            p.translate(rx, ry, rz);
            shakeIntensity *= 0.9;
            if (shakeIntensity < 0.1) shakeIntensity = 0;
        }

        // Lighting
        p.ambientLight(130, 120, 110);
        p.directionalLight(255, 250, 240, -0.8, 1, -0.5); 
        p.pointLight(255, 200, 150, 0, -500, 0); 

        // --- MOVEMENT ---
        let isMoving = false;
        const moveSpeed = 8;
        const rotSpeed = 0.05;
        
        if (p.keyIsDown(87)) { worldPos.z += Math.cos(heading)*moveSpeed; worldPos.x += Math.sin(heading)*moveSpeed; isMoving = true; }
        if (p.keyIsDown(83)) { worldPos.z -= Math.cos(heading)*moveSpeed; worldPos.x -= Math.sin(heading)*moveSpeed; isMoving = true; }
        if (p.keyIsDown(65)) { heading += rotSpeed; isMoving = true; }
        if (p.keyIsDown(68)) { heading -= rotSpeed; isMoving = true; }

        // Smooth Movement Intensity Transition
        movementIntensity += (isMoving ? 1 : -1) * 0.1;
        movementIntensity = Math.max(0, Math.min(1, movementIntensity));

        if (movementIntensity > 0.01) {
            walkCycle += 0.3 * movementIntensity;
            // Footsteps particles
            if(p.frameCount % 5 === 0 && movementIntensity > 0.5) {
                const backX = -Math.sin(heading)*40;
                const backZ = -Math.cos(heading)*40;
                const h = getTerrainHeight(worldPos.x + backX, worldPos.z + backZ);
                if (h > 0) { 
                    particles.push({
                    type: 'dust',
                    x: worldPos.x + backX, y: -h - 5, z: worldPos.z + backZ, 
                    vx: p.random(-2,2), vy: -2, vz: p.random(-2,2),
                    life: 1.0, color: '#d97706', size: p.random(4, 8)
                    });
                } else {
                     particles.push({
                    type: 'dust',
                    x: worldPos.x + backX, y: -h - 2, z: worldPos.z + backZ,
                    vx: p.random(-2,2), vy: -4, vz: p.random(-2,2),
                    life: 0.8, color: '#bae6fd', size: p.random(3, 6)
                    });
                }
            }
        } 

        // --- RENDER SCENE ---
        p.push();
        p.rotateY(-heading);
        p.translate(-worldPos.x, 0, -worldPos.z);
        
        // Ground Chunks
        p.noStroke();
        const startX = Math.floor((worldPos.x - RENDER_DIST) / CHUNK_SIZE) * CHUNK_SIZE;
        const endX = Math.floor((worldPos.x + RENDER_DIST) / CHUNK_SIZE) * CHUNK_SIZE;
        const startZ = Math.floor((worldPos.z - RENDER_DIST) / CHUNK_SIZE) * CHUNK_SIZE;
        const endZ = Math.floor((worldPos.z + RENDER_DIST) / CHUNK_SIZE) * CHUNK_SIZE;
        
        for (let x = startX; x <= endX; x += CHUNK_SIZE) {
            for (let z = startZ; z <= endZ; z += CHUNK_SIZE) {
                if (p.dist(x, z, worldPos.x, worldPos.z) > RENDER_DIST) continue;

                const h = getTerrainHeight(x, z);
                const bh = Math.max(50, h + 50);
                const by = -h + bh/2;
                
                if (h < 0) { 
                    p.push();
                    p.translate(x, 0 + 2.5, z); 
                    p.fill(30, 144, 255, 180); 
                    p.specularMaterial(255);
                    p.shininess(100);
                    p.box(CHUNK_SIZE, 5, CHUNK_SIZE);
                    p.pop();
                    
                    p.push();
                    const sandH = bh;
                    const sandY = -h + sandH/2 + 5; 
                    p.translate(x, sandY, z);
                    p.fill('#c2b280');
                    p.box(CHUNK_SIZE, sandH, CHUNK_SIZE);
                    p.pop();
                } else {
                    p.push();
                    p.translate(x, by, z); 

                    let terrainColor = '#d97706'; 
                    if (h > 60) terrainColor = '#92400e'; 
                    else {
                        const n = p.noise(x*0.1, z*0.1);
                        if(n > 0.6) terrainColor = '#b45309';
                        else if(n < 0.3) terrainColor = '#f59e0b';
                    }
                    
                    const dist = p.dist(x, z, worldPos.x, worldPos.z);
                    drawLegoBlock(CHUNK_SIZE-2, bh, CHUNK_SIZE-2, terrainColor, 'brick', dist < 500);
                    
                    if (dist < 400 && h < 60 && h > 10) {
                        const r = (Math.sin(x * 99 + z * 77) + 1) / 2;
                        if (r > 0.9) {
                            drawStud(p.random(-30,30), -bh/2-2, p.random(-30,30), '#a8a29e');
                        } else if (r < 0.05) {
                             drawStud(p.random(-30,30), -bh/2-2, p.random(-30,30), '#fbcfe8'); 
                        }
                    }
                    p.pop();
                }
            }
        }

        // Clouds
        for (let c of clouds) {
            drawCloud(c);
        }

        // Objects & Interaction
        for (let obj of worldObjects) {
             const dist = p.dist(obj.x, obj.z, worldPos.x, worldPos.z);
             if (dist > RENDER_DIST) continue;

             // Tumbleweed Logic
             if (obj.type === 'tumbleweed' && obj.active) {
                 // Global Wind + random jitter
                 const globalWind = (p.noise(p.millis()*0.0005) - 0.5) * 2;
                 obj.vx = (obj.vx || 0) * 0.9 + globalWind * 0.1 + p.random(-0.05, 0.05); 
                 obj.vz = (obj.vz || 0) * 0.9 + p.random(-0.05, 0.05);
                 obj.vy = (obj.vy || 0);

                 // Dust Devil Suction for Tumbleweeds
                 dustDevils.forEach(dd => {
                     const dx = obj.x - dd.x;
                     const dz = obj.z - dd.z;
                     const d = Math.sqrt(dx*dx + dz*dz);
                     if (d < dd.size + 50) {
                          const angle = Math.atan2(dz, dx);
                          // Vortex forces
                          obj.vx! -= Math.cos(angle) * 1.0; // In
                          obj.vz! -= Math.sin(angle) * 1.0;
                          obj.vx! += Math.cos(angle + p.PI/2) * 1.5; // Spin
                          obj.vz! += Math.sin(angle + p.PI/2) * 1.5;
                          obj.vy! -= 1.0; // Lift
                     }
                 });

                 // Update Pos
                 obj.x += obj.vx!;
                 obj.z += obj.vz!;
                 obj.y += obj.vy!;

                 // Ground / Gravity
                 const h = getTerrainHeight(obj.x, obj.z);
                 const groundY = -h;
                 obj.vy! += 0.5; // gravity
                 
                 if (obj.y > groundY - 15) {
                     obj.y = groundY - 15;
                     obj.vy! *= -0.5; // bounce
                 }

                 // Collision with player
                 if (dist < 50) {
                     const dx = obj.x - worldPos.x;
                     const dz = obj.z - worldPos.z;
                     const ang = Math.atan2(dz, dx);
                     const force = 10;
                     obj.vx! += Math.cos(ang) * force;
                     obj.vz! += Math.sin(ang) * force;
                 }
             }
             
             // DESTRUCTIBLE INTERACTION
             // Check if scorpion (at worldPos) hits the object
             // Extended logic: If attacking, destruction radius increases forward
             let destructionRadius = 60;
             let offsetZ = 0;
             if (isAttacking) {
                 destructionRadius = 100; // Increased radius
                 offsetZ = 50; // Attack reaches further
             }

             // Approximate scorpion tip position in world space
             const scorpTipX = worldPos.x + Math.sin(heading) * offsetZ;
             const scorpTipZ = worldPos.z + Math.cos(heading) * offsetZ;
             
             if (p.dist(obj.x, obj.z, scorpTipX, scorpTipZ) < destructionRadius && obj.active) {
                 obj.active = false;
                 
                 // --- QUEST CHECK ---
                 checkQuestProgress(obj.type);
                 
                 // EXPLOSION LOGIC for BARREL
                 if (obj.type === 'barrel') {
                     shakeIntensity += 15;
                     // Blast nearby objects
                     worldObjects.forEach(other => {
                         if (other.active && p.dist(obj.x, obj.z, other.x, other.z) < 300) {
                             other.active = false; // Chain reaction
                             checkQuestProgress(other.type); // Chain reaction counts too!
                         }
                     });
                     // Blast particles
                     particles.forEach(pt => {
                          const d = p.dist(pt.x, pt.z, obj.x, obj.z);
                          if (d < 400) {
                              const angle = Math.atan2(pt.z - obj.z, pt.x - obj.x);
                              const blast = (400 - d) * 0.5;
                              pt.vx += Math.cos(angle) * blast;
                              pt.vz += Math.sin(angle) * blast;
                              pt.vy -= blast * 0.5;
                          }
                     });
                     // Spawn Fire
                     for(let k=0; k<40; k++) {
                         particles.push({
                             type: 'fire',
                             x: obj.x + p.random(-10,10), y: obj.y-10, z: obj.z + p.random(-10,10),
                             vx: p.random(-5,5), vy: p.random(-15,-5), vz: p.random(-5,5),
                             life: p.random(0.5, 1.5), color: '', size: p.random(10, 30)
                         });
                     }
                 } else if (obj.type === 'chest') {
                     // GOLD LOOT
                      for(let k=0; k<15; k++) {
                         particles.push({
                             type: 'gold',
                             x: obj.x, y: obj.y-10, z: obj.z,
                             vx: p.random(-5,5), vy: p.random(-10,-5), vz: p.random(-5,5),
                             rvx: p.random(-0.2,0.2), rvy: p.random(0.5), rvz: p.random(-0.2,0.2),
                             life: 5.0, color: '#fbbf24', size: 5
                         });
                     }
                 }

                 // SPAWN DEBRIS (Standard)
                 const debrisCount = p.random(10, 20);
                 shakeIntensity += 4; // Smash shake
                 
                 // Apply BLAST FORCE to nearby particles
                 particles.forEach(pt => {
                     if (pt.type === 'debris') {
                         const d = p.dist(pt.x, pt.z, scorpTipX, scorpTipZ);
                         if (d < 150) {
                             const angle = Math.atan2(pt.z - scorpTipZ, pt.x - scorpTipX);
                             const blast = (150 - d) * 0.2;
                             pt.vx += Math.cos(angle) * blast;
                             pt.vz += Math.sin(angle) * blast;
                             pt.vy -= blast * 0.5; // Kick up
                         }
                     }
                 });

                 for(let k=0; k<debrisCount; k++) {
                     particles.push({
                         type: 'debris',
                         x: obj.x + p.random(-10, 10), 
                         y: obj.y - 20, 
                         z: obj.z + p.random(-10, 10),
                         vx: p.random(-15,15), // More violent explosion
                         vy: p.random(-35, -15), 
                         vz: p.random(-15,15),
                         rvx: p.random(-0.3, 0.3),
                         rvy: p.random(-0.3, 0.3),
                         rvz: p.random(-0.3, 0.3),
                         life: 3.0, 
                         color: obj.type === 'cactus' ? '#15803d' : (obj.type === 'ruin' ? '#e5e5e5' : '#78716c'),
                         size: p.random(5, 10),
                         shape: obj.type === 'cactus' || obj.type === 'palm' ? 'cylinder' : 'box'
                     });
                 }
                 
                 // Dust puff
                 for(let k=0; k<8; k++) {
                    particles.push({
                        type: 'dust',
                        x: obj.x, y: obj.y-10, z: obj.z,
                        vx: p.random(-8,8), vy: p.random(-8,-2), vz: p.random(-8,8),
                        life: 1.2, color: '#d6d3d1', size: 12
                    });
                 }
             }
             if (!obj.active) continue;

             p.push();
             p.translate(obj.x, obj.y, obj.z);
             if (obj.type !== 'tumbleweed') p.rotateY(obj.rot); // Tumbleweeds rotate freely in their draw fn
             
             if (obj.type === 'cactus') drawCactus(obj, dist);
             else if (obj.type === 'rock') drawRock(obj, dist);
             else if (obj.type === 'ruin') drawRuin(obj, dist);
             else if (obj.type === 'palm') drawPalm(obj, dist);
             else if (obj.type === 'barrel') drawBarrel(obj);
             else if (obj.type === 'chest') drawChest(obj);
             else if (obj.type === 'tumbleweed') drawTumbleweed(obj);
             else if (obj.type === 'technic_pin') drawTechnicPinDebris(obj);
             else if (obj.type === 'small_wall') drawSmallWall(obj, dist);
             else if (obj.type === 'arch') drawArch(obj, dist);
             else if (obj.type === 'brick_cluster') drawBrickCluster(obj);
             else if (obj.type === 'skull') {
                 drawLegoBlock(20, 15, 20, '#fef3c7', 'brick', false);
             }
             p.pop();
        }

        updateDustDevils();
        updateParticles();
        p.pop(); 

        // --- DRAW SCORPION ---
        const hAtPos = getTerrainHeight(worldPos.x, worldPos.z);
        const surfaceY = hAtPos < 0 ? 0 : -hAtPos;
        
        // Dynamic Standing Height Logic
        let targetHeight = 35;
        if (isDefending) targetHeight = 15; // Hunker down very low
        if (isAttacking) targetHeight = 45; // Rear up slightly
        
        currentHeight += (targetHeight - currentHeight) * 0.1;
        
        const bodyY = surfaceY - currentHeight;

        p.push();
        p.translate(0, bodyY, 0); 
        
        // Shadow
        p.push();
        p.translate(0, currentHeight + 1, 0); 
        p.rotateX(p.PI/2);
        p.fill(0, 80);
        p.noStroke();
        p.ellipse(0, 0, 100, 120);
        p.pop();

        // IK Target Logic
        let desiredTarget: Vector3 = [0,0,0];
        const time = p.millis() * 0.001;

        if (isAttacking) {
            // Aggressive Stabbing Motion
            // Oscillate Y and Z to simulate stabbing repeatedly
            const stabFreq = 20; 
            const stabAmp = 40;
            desiredTarget = [
                Math.sin(time * 10) * 20, 
                20 + Math.sin(time * stabFreq) * 30, 
                160 + Math.cos(time * stabFreq) * stabAmp
            ]; 
        } else if (isDefending) {
            // High, shield over head, pulled back
            desiredTarget = [0, -120, 30]; 
        } else {
             // Normal Mouse Control
             const sensitivity = 0.5;
             const rawMX = (p.mouseX - p.width/2) * sensitivity * 2;
             const rawMY = (p.mouseY - p.height/2) * sensitivity * 2;
             const rawMZ = 100 + Math.sin(time) * 50;
             desiredTarget = [rawMX, rawMY, rawMZ];
        }

        // Linear Interpolation for Smooth movement
        // Attack needs to be snappier
        const lerpSpeed = isAttacking ? 0.3 : 0.1; 
        currentTailTarget[0] += (desiredTarget[0] - currentTailTarget[0]) * lerpSpeed;
        currentTailTarget[1] += (desiredTarget[1] - currentTailTarget[1]) * lerpSpeed;
        currentTailTarget[2] += (desiredTarget[2] - currentTailTarget[2]) * lerpSpeed;

        let armature = twoPassFabrik(bodyChain, currentTailTarget, tailAnchor);

        // Arm/Claw Animation Logic
        let targetArmAngle = p.PI/6; // 30 deg neutral
        let targetClawOpen = 0.2;

        if (isDefending) {
            targetArmAngle = p.PI/1.5; // Fold deeply in to cover face
            targetClawOpen = 0.0; // Closed tight
        } else if (isAttacking) {
            targetArmAngle = -p.PI/8; // Point widely forward
            targetClawOpen = 0.8; // Wide open
        }

        smoothArmAngle += (targetArmAngle - smoothArmAngle) * 0.15;
        smoothClawOpen += (targetClawOpen - smoothClawOpen) * 0.15;

        p.noStroke();

        // --- DETAILED LEGS (Technic style with pins) ---
        const legOffsets = [-20, -20, 0, 0, 20, 20, 40, 40];
        const legSides = [1, -1, 1, -1, 1, -1, 1, -1];
        
        for(let i=0; i<8; i++) {
            p.push();
            const side = legSides[i];
            const zOff = legOffsets[i];
            
            p.translate(25*side, 5, zOff); // Hip attach point
            
            p.push();
            p.rotateY(p.PI/2);
            drawPin();
            p.pop();
            
            // Refined Walk Cycle: Interpolate stride/lift with movementIntensity
            let strideScale = 0.4 * movementIntensity; 
            if (isDefending) strideScale = 0.2 * movementIntensity; 
            if (isAttacking) strideScale = 0.6 * movementIntensity; 
            
            // Idle breathing animation
            const idleOffset = (1 - movementIntensity) * Math.sin(time * 2 + zOff) * 0.05;

            const stride = p.sin(walkCycle + zOff*0.1) * strideScale;
            const lift = Math.max(0, p.cos(walkCycle + zOff*0.1)) * strideScale;
            
            p.rotateY(stride * side * 0.8); 
            
            // Hunker Logic: Spread legs out more when defending/low
            let stanceSpread = isDefending ? 0.5 : 0;
            p.rotateZ((-lift * side) + (side * -0.3) - (side * stanceSpread) + idleOffset); 
            
            // Upper Leg
            p.rotateZ(side * -0.8); 
            drawTechnicBeam(40, '#374151'); 

            // Knee Joint
            p.translate(0, 40, 0); 
            p.push(); 
            p.rotateX(p.PI/2);
            drawPin();
            p.pop();
            
            // Refined Knee Bend:
            // 1. Base bend changes with defense mode
            // 2. Add extra bend when lifted (natural stepping)
            // 3. Add idle breathing
            let baseKneeBend = isDefending ? 3.0 : 2.5;
            let dynamicBend = lift * 1.5; // Bend more when foot is up
            let idleKnee = (1 - movementIntensity) * Math.cos(time * 2 + zOff) * 0.1;
            
            p.rotateZ((side * baseKneeBend) + (stride * 0.2 * side) + (side * dynamicBend) + (side * idleKnee)); 
            
            // Lower Leg
            drawTechnicBeam(50, '#374151');

            // --- Articulated Foot Joint ---
            p.translate(0, 50, 0);
            p.push();
            p.rotateX(p.PI/2);
            drawPin();
            p.pop();

            // Refined Foot Flex:
            // Only flex when moving significantly, otherwise flat to ground
            // Blend nicely using movementIntensity
            const footFlex = ((stride * 0.5 - lift * 1.2) * side) * movementIntensity; 
            
            // Slight ankle idle adjustment
            const idleAnkle = (1 - movementIntensity) * Math.sin(time * 3 + zOff) * 0.05;

            p.rotateZ(side * 0.3 + footFlex + idleAnkle); 

            // Foot Assembly
            p.fill('#1F2937'); 
            p.cylinder(4, 4); 
            p.translate(0, 4, 0);
            p.cone(3, 10); 
            
            p.pop();
        }

        // --- SEGMENTED BODY CHASSIS ---
        p.push();
        
        // 1. Central Spine
        p.translate(0, -5, 10);
        drawTechnicBeam(100, '#4b5563'); 
        
        // 2. Main Body Block
        p.translate(0, -10, -20);
        drawLegoBlock(40, 20, 40, colorsRef.current.base, 'brick');
        // Vents
        p.translate(0, -11, 0);
        drawLegoBlock(30, 2, 30, '#111827', 'tile'); 
        p.translate(0, 11, 0);

        // 3. Side Armor Panels
        p.translate(0, 5, 40); 
        
        // Left Panel
        p.push();
        p.translate(-25, 0, 0);
        p.rotateZ(-0.2);
        drawLegoBlock(20, 10, 60, colorsRef.current.accent, 'plate');
        p.pop();

        // Right Panel
        p.push();
        p.translate(25, 0, 0);
        p.rotateZ(0.2);
        drawLegoBlock(20, 10, 60, colorsRef.current.accent, 'plate');
        p.pop();

        // 4. Head Section
        p.translate(0, 5, 30);
        drawLegoBlock(30, 15, 20, colorsRef.current.base, 'brick');
        
        // Sensor Array / Eyes
        p.translate(0, -5, 10);
        // Change eye color on attack
        p.fill(isAttacking ? '#ef4444' : '#fbbf24'); 
        p.specularMaterial(255);
        p.shininess(100);
        p.box(10, 5, 5);
        
        // Windshield
        p.translate(0, -8, -5);
        p.fill(0, 200, 255, 150); 
        p.box(25, 8, 15);
        
        // Mandibles
        p.translate(0, 13, 5); 
        const mandibleSpeed = isAttacking ? 30 : 10;
        p.push();
        p.fill(200);
        p.translate(12, 5, 5);
        p.rotateY(-0.3 + Math.sin(time*mandibleSpeed)*0.3); 
        drawLegoBlock(5, 5, 15, '#e5e5e5', 'plate'); 
        p.pop();
        p.push();
        p.fill(200);
        p.translate(-12, 5, 5);
        p.rotateY(0.3 - Math.sin(time*mandibleSpeed)*0.3);
        drawLegoBlock(5, 5, 15, '#e5e5e5', 'plate');
        p.pop();

        p.pop(); // End Body

        // --- Claws ---
        const claw = (s: number) => {
            p.push();
            p.translate(35*s, 0, 55);
            
            p.fill('#4b5563'); p.sphere(8);
            
            // Apply smoothed arm angle
            p.rotateY((smoothArmAngle + Math.sin(time)*0.05) * -s);
            drawTechnicBeam(30, '#374151');
            
            p.translate(0, 30, 0);
            p.push(); p.rotateX(p.PI/2); drawPin(); p.pop(); 
            
            p.rotateZ(p.PI/2 * s); 
            drawTechnicBeam(30, '#374151');
            
            p.translate(0, 30, 0);
            p.rotateZ(-p.PI/2 * s);
            
            drawLegoBlock(15, 12, 20, colorsRef.current.base, 'brick');
            
            p.translate(0, 0, 15);
            
            // Pincers - Use smoothClawOpen with INTENSE snapping on attack
            // Math.sin(time*30) creates a fast buzz saw effect
            const pinch = isAttacking ? Math.abs(Math.sin(time*30))*0.4 : Math.sin(time*3)*0.05;

            p.push();
            p.rotateY(smoothClawOpen + pinch);
            drawLegoBlock(4, 10, 20, '#e5e5e5', 'plate'); 
            p.pop();
            p.push();
            p.rotateY(-(smoothClawOpen + pinch));
            drawLegoBlock(4, 10, 20, '#e5e5e5', 'plate'); 
            p.pop();

            p.pop();
        }
        claw(1); claw(-1);

        // --- Armored Tail ---
        let prevTip = tailAnchor;
        for (let i = 0; i < armature.length; i++) {
          let v = scalarMultiply(armature[i].length, armature[i].direction);
          let vTip = vectorAdd(prevTip, v);
          
          p.push();
          p.translate(prevTip[0], prevTip[1], prevTip[2]);
          let vec = vectorSubtract(vTip, prevTip);
          let len = vectorMagnitude(vec);
          let angles = eulerAngles(vec);
          p.rotateZ(angles[0]);
          p.rotateX(angles[1]);
          
          p.fill('#4b5563'); 
          p.sphere(9);
          
          p.translate(0, len/2, 0);
          
          if(i === armature.length-1) { 
              p.push();
              p.translate(0, -len/4, 0);
              p.fill(colorsRef.current.accent);
              p.cone(10, len/2);
              
              p.translate(0, len/2, 0);
              p.fill(isAttacking ? '#ef4444' : '#a3e635'); // Venom color change
              p.specularMaterial(255);
              p.shininess(80);
              p.sphere(6);
              
              // VENOM SPRAY EMITTER
              if (isAttacking && p.frameCount % 4 === 0) {
                 // Calculate world position of tip roughly by adding local translation to current matrix
                 // Note: Exact world extraction in P5 WebGL is hard without matrix math, 
                 // but we can approximate it or use the loop accumulation
                 // Here we simply spawn at the calculated 'vTip' which IS world space (relative to body center)
                 // We need to add body position
                 const absTipX = vTip[0];
                 const absTipY = vTip[1] + bodyY;
                 const absTipZ = vTip[2];
                 
                 // Spawn venom
                 particles.push({
                     type: 'venom',
                     x: absTipX + worldPos.x, // Transform back to world
                     y: absTipY,
                     z: absTipZ + worldPos.z,
                     vx: p.random(-2, 2) + Math.sin(heading)*10, // Shoot forward relative to facing
                     vy: p.random(-5, 5),
                     vz: p.random(-2, 2) + Math.cos(heading)*10,
                     life: 1.0,
                     color: '#00ff00',
                     size: p.random(2, 5)
                 });
              }

              p.translate(0, 8, 0);
              p.fill('#111827');
              p.cone(3, 15);
              p.pop();
          } else {
              drawTechnicBeam(len - 10, '#374151');
              p.push();
              p.translate(0, 0, -8); 
              p.rotateX(p.PI/2);
              drawLegoBlock(12, 5, len-15, colorsRef.current.base, 'plate', false);
              p.pop();
          }
          p.pop();
          prevTip = vTip;
        }

        p.pop(); 
      };
    };

    p5Instance.current = new p5(sketch);

    return () => {
      p5Instance.current?.remove();
    };
  }, []);

  return (
    <div className="relative w-full h-screen bg-sky-300 overflow-hidden">
      <div ref={sketchRef} className="absolute inset-0 z-0" />
      
      {/* UI Overlay */}
      <div className="absolute top-4 left-4 z-10 p-4 bg-gray-900/80 backdrop-blur-md rounded-xl border border-yellow-800 shadow-2xl text-white w-64 pointer-events-auto">
        <h1 className="text-xl font-bold mb-1 text-yellow-500">Scorpion-MK3</h1>
        <p className="text-xs text-yellow-200/50 mb-4">Tactical Mode</p>
        
        {/* QUEST TRACKER */}
        <div className="mb-4 p-3 bg-black/40 rounded border border-yellow-500/30">
            <h2 className="text-xs uppercase text-yellow-500 font-bold mb-1 tracking-widest">Active Mission</h2>
            {QUESTS[questIndex] ? (
                <>
                <p className="text-sm font-medium text-gray-200">{QUESTS[questIndex].text}</p>
                <div className="w-full bg-gray-700 h-1.5 mt-2 rounded-full overflow-hidden">
                    <div 
                        className="bg-yellow-500 h-full transition-all duration-300 ease-out"
                        style={{ width: `${(questProgress / QUESTS[questIndex].count) * 100}%`}}
                    />
                </div>
                <p className="text-right text-[10px] text-gray-400 mt-1">{questProgress} / {QUESTS[questIndex].count}</p>
                </>
            ) : (
                <p className="text-sm text-green-400">All Systems Operational. Free Play.</p>
            )}
        </div>

        <div className="space-y-4">
          <div>
            <label className="text-xs uppercase tracking-wider text-gray-400 block mb-2">Chassis Color</label>
            <div className="flex gap-2">
               {['#D97706', '#DC2626', '#16A34A', '#2563EB'].map(c => (
                 <button 
                   key={c}
                   onClick={() => setBaseColor(c)}
                   className={`w-8 h-8 rounded-full border-2 transition-transform hover:scale-110 ${baseColor === c ? 'border-white scale-110' : 'border-transparent'}`}
                   style={{backgroundColor: c}}
                 />
               ))}
            </div>
          </div>
          <div>
            <label className="text-xs uppercase tracking-wider text-gray-400 block mb-2">Armor Color</label>
            <div className="flex gap-2">
               {['#1F2937', '#F3F4F6', '#4B5563', '#000000'].map(c => (
                 <button 
                   key={c}
                   onClick={() => setAccentColor(c)}
                   className={`w-8 h-8 rounded-full border-2 transition-transform hover:scale-110 ${accentColor === c ? 'border-white scale-110' : 'border-transparent'}`}
                   style={{backgroundColor: c}}
                 />
               ))}
            </div>
          </div>
        </div>

        <div className="mt-6 pt-4 border-t border-gray-700 text-xs text-gray-500 space-y-1">
           <p className="font-bold text-gray-300 mb-2">Controls</p>
           <p><span className="text-yellow-500 font-bold">WASD</span> to Move</p>
           <p><span className="text-yellow-500 font-bold">MOUSE</span> to Aim Tail</p>
           <p><span className="text-red-500 font-bold">HOLD X</span> to Attack</p>
           <p><span className="text-blue-500 font-bold">HOLD V</span> to Defend</p>
        </div>
      </div>

      {/* MISSION NOTIFICATION */}
      {notification && (
          <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none z-50 animate-bounce">
              <div className="bg-yellow-500/90 text-black px-8 py-4 rounded-lg shadow-[0_0_30px_rgba(234,179,8,0.6)] border-2 border-white transform scale-125">
                  <h2 className="text-2xl font-black uppercase tracking-widest">{notification}</h2>
              </div>
          </div>
      )}
    </div>
  );
};

export default LegoScorpion;
