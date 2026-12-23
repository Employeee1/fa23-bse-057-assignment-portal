pipeline {
  agent any

  options {
    timestamps()
    disableConcurrentBuilds()
    buildDiscarder(logRotator(numToKeepStr: '30'))
  }

  environment {
    IMAGE_NAME = 'assignment-portal'
    PORTAL_CONTAINER = 'assignment-portal'
    DOCKERHUB_REPO = 'assignment-portal'
    DOCKER_TEST_CONTAINER = "portal-test-docker-${env.BUILD_NUMBER}"
    COMPOSE_TEST_CONTAINER = "portal-test-compose-${env.BUILD_NUMBER}"
  }

  stages {
    stage('Docker Versions') {
      steps {
        sh 'docker version'
        sh 'docker compose version'
      }
    }

    stage('Build') {
      steps {
        script {
          env.GIT_SHA = sh(script: 'git rev-parse HEAD', returnStdout: true).trim()
          env.SHORT_SHA = env.GIT_SHA.take(7)
          env.IMAGE = "${env.IMAGE_NAME}:${env.SHORT_SHA}"
        }
        sh 'docker build -t "$IMAGE" -t "$IMAGE_NAME:build-$BUILD_NUMBER" .'
      }
    }

    stage('Test with Docker') {
      steps {
        sh 'rm -rf test-results && mkdir -p test-results'
        sh 'docker run --name "$DOCKER_TEST_CONTAINER" "$IMAGE" npm test'
      }
      post {
        always {
          sh '''
            docker cp "$DOCKER_TEST_CONTAINER:/app/reports/junit.xml" test-results/docker-junit.xml \
              && sed -i 's/classname="test"/classname="Test with Docker"/' test-results/docker-junit.xml || true
            docker rm -f "$DOCKER_TEST_CONTAINER" || true
          '''
        }
      }
    }

    stage('Test with Compose') {
      steps {
        sh 'PORTAL_IMAGE="$IMAGE" docker compose run -T --no-deps --name "$COMPOSE_TEST_CONTAINER" test'
      }
      post {
        always {
          sh '''
            docker cp "$COMPOSE_TEST_CONTAINER:/app/reports/junit.xml" test-results/compose-junit.xml \
              && sed -i 's/classname="test"/classname="Test with Compose"/' test-results/compose-junit.xml || true
            docker rm -f "$COMPOSE_TEST_CONTAINER" || true
          '''
        }
      }
    }

    stage('Deploy') {
      steps {
        sh 'PORTAL_IMAGE="$IMAGE" docker compose up -d --no-build portal'
        sh 'docker tag "$IMAGE" "$IMAGE_NAME:latest"'
        sh 'docker compose ps portal'
      }
    }

    stage('Push to Docker Hub') {
      steps {
        withCredentials([usernamePassword(credentialsId: 'dockerhub', usernameVariable: 'DOCKERHUB_USER', passwordVariable: 'DOCKERHUB_TOKEN')]) {
          sh '''
            if [ -z "$DOCKERHUB_USER" ] || [ -z "$DOCKERHUB_TOKEN" ]; then
              echo "Docker Hub credential 'dockerhub' is empty: skipping the push."
              exit 0
            fi
            echo "$DOCKERHUB_TOKEN" | docker login -u "$DOCKERHUB_USER" --password-stdin
            docker tag "$IMAGE" "$DOCKERHUB_USER/$DOCKERHUB_REPO:$GIT_SHA"
            docker push "$DOCKERHUB_USER/$DOCKERHUB_REPO:$GIT_SHA"
            docker logout
            echo "Image URL: https://hub.docker.com/r/$DOCKERHUB_USER/$DOCKERHUB_REPO/tags?name=$GIT_SHA"
          '''
        }
      }
    }

    stage('Health Check') {
      steps {
        sh '''
          for i in $(seq 1 30); do
            status=$(docker inspect --format '{{.State.Health.Status}}' "$PORTAL_CONTAINER")
            echo "Attempt $i: container health is $status"
            if [ "$status" = "healthy" ]; then
              echo "HTTP check:"
              curl -fsS http://host.docker.internal:3000/health
              echo
              curl -fsS -o /dev/null -w "GET / -> HTTP %{http_code}\n" http://host.docker.internal:3000/
              exit 0
            fi
            sleep 2
          done
          echo "Portal did not become healthy in time"
          docker logs --tail 50 "$PORTAL_CONTAINER"
          exit 1
        '''
      }
    }
  }

  post {
    always {
      junit allowEmptyResults: true, testResults: 'test-results/*.xml'
    }
  }
}
