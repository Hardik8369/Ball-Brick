// Loading animation
    let loadingPercentage = 0;
    const overlay = document.getElementById('overlay');
    const loadingText = document.getElementById('loading-text');
    const loadingBarFill = document.getElementById('loading-bar-fill');
    const titleContainer = document.getElementById('title-container');
    const menu = document.getElementById('menu');

    // Ensure title and menu are hidden until the 3D scene starts
    titleContainer.style.display = 'none';
    menu.style.display = 'none';

    const loadingInterval = setInterval(() => {
      loadingPercentage += 1;
      loadingText.textContent = `Loading... ${loadingPercentage}%`;
      loadingBarFill.style.width = `${loadingPercentage}%`;

      if (loadingPercentage >= 100) {
        clearInterval(loadingInterval);

        // Hide the overlay after loading
        overlay.style.display = 'none';

        // Show the title and menu for the animation page
        titleContainer.style.display = 'flex';
        menu.style.display = 'flex';

        // Start 3D animation after loading completes
        initScene();
      }
    }, 30); // Adjust speed of loading

    // Initialize 3D animation
    function initScene() {
      // Scene setup
      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
      const renderer = new THREE.WebGLRenderer();
      renderer.setSize(window.innerWidth, window.innerHeight);
      document.body.appendChild(renderer.domElement);

      // Create the ball
      const ballGeometry = new THREE.SphereGeometry(1, 32, 32);
      const ballMaterial = new THREE.MeshStandardMaterial({ color: 0xff4500, emissive: 0xff5722 });
      const ball = new THREE.Mesh(ballGeometry, ballMaterial);
      ball.position.set(0, 0, 5); // Start position of the ball
      scene.add(ball);

      // Create the brick wall
      const brickMaterial = new THREE.MeshStandardMaterial({ color: 0xffcc99 });
      const bricks = [];
      for (let x = -3; x <= 3; x++) {
        for (let y = -3; y <= 3; y++) {
          const brick = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.5), brickMaterial);
          brick.position.set(x * 0.55, y * 0.55, 0);
          bricks.push(brick);
          scene.add(brick);
        }
      }

      // Add lighting
      const ambientLight = new THREE.AmbientLight(0xffffff, 0.6);
      scene.add(ambientLight);

      const pointLight = new THREE.PointLight(0xffffff, 1, 100);
      pointLight.position.set(5, 5, 5);
      scene.add(pointLight);

      // Camera position
      camera.position.z = 10;

      // Ball smashing animation
      let velocity = -0.1; // Speed of the ball
      let exploded = false; // Track if the bricks exploded
      const explosionStrength = 1.5;

      function animate() {
        requestAnimationFrame(animate);

        // Ball movement
        if (!exploded) {
          ball.position.z += velocity;

          // Check collision with the brick wall
          if (ball.position.z <= 0.6) {
            exploded = true;

            // Apply explosion effect to bricks
            bricks.forEach(brick => {
              const randomDirection = new THREE.Vector3(
                (Math.random() - 0.5) * explosionStrength,
                (Math.random() - 0.5) * explosionStrength,
                (Math.random() - 0.5) * explosionStrength
              );
              brick.userData.velocity = randomDirection;
            });
          }
        } else {
          // Move bricks outward
          bricks.forEach(brick => {
            if (brick.userData.velocity) {
              brick.position.add(brick.userData.velocity);
              brick.rotation.x += 0.05;
              brick.rotation.y += 0.05;
            }
          });
        }

        renderer.render(scene, camera);
      }

      animate();
    }

    // Button Actions
    function playGame() {
      alert("Play Game clicked! Start your game logic here.");
    }

    function openOptions() {
      alert("Options clicked! Open options menu here.");
    }

    function quitGame() {
      alert("Quit Game clicked! Handle quitting logic here.");
    }
