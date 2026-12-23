# Build (và tùy chọn push) Docker images theo tag phiên bản (KHÔNG dùng `latest`).
# Cách dùng:
#   .\scripts\build-and-push.ps1 -DockerUser tonton15 -ImageTag v1.0
#   .\scripts\build-and-push.ps1 -DockerUser tonton15 -ImageTag v1.0 -Push
param(
  [string]$DockerUser = "tonton15",
  [string]$ImageTag = "v1.0",
  [switch]$Push
)

$ErrorActionPreference = "Stop"

if ($ImageTag -eq "latest") {
  Write-Error "Do not use the 'latest' tag. Specify a version tag such as v1.0."
  exit 1
}

$BackendImage = "$DockerUser/todo-backend:$ImageTag"
$FrontendImage = "$DockerUser/todo-frontend:$ImageTag"

Write-Host ">>> Building $BackendImage..."
docker build -t $BackendImage ./backend

Write-Host ">>> Building $FrontendImage..."
docker build --build-arg VITE_API_BASE_URL=/api -t $FrontendImage ./frontend

if ($Push) {
  Write-Host ">>> Pushing images to registry..."
  docker push $BackendImage
  docker push $FrontendImage
  Write-Host "OK: Pushed $BackendImage and $FrontendImage."
} else {
  Write-Host "OK: Built $BackendImage and $FrontendImage (add -Push to publish)."
}
