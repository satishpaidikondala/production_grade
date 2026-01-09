# Upgradeable TokenVault System

This project implements a production-grade upgradeable smart contract system using the UUPS proxy pattern. It demonstrates secure upgrades from V1 to V3, storage layout management, and role-based access control.

## Installation

1.  Clone the repository.
2.  Install dependencies:
    ```bash
    npm install
    ```

## Running Tests

Run the full test suite:
```bash
npx hardhat test
```

## Docker Support

You can also run the tests using Docker:

1.  **Build the image**:
    ```bash
    docker build -t tokenvault .
    ```

2.  **Run tests**:
    ```bash
    docker run tokenvault
    ```

### Using Docker Compose

Alternatively, you can use Docker Compose:

```bash
docker compose up
```

## Deployment and Upgrades

Scripts are provided in the `scripts/` directory to deploy and upgrade the contracts.

1.  **Deploy V1**:
    ```bash
    npx hardhat run scripts/deploy-v1.js
    ```
    This deploys the UUPS proxy pointing to V1 implementation. The proxy address is saved to `deployed_v1.txt`.

2.  **Upgrade to V2**:
    ```bash
    npx hardhat run scripts/upgrade-to-v2.js
    ```
    Upgrades the proxy to use V2 implementation, preserving state and adding yield functionality.

3.  **Upgrade to V3**:
    ```bash
    npx hardhat run scripts/upgrade-to-v3.js
    ```
    Upgrades to V3, adding withdrawal delays and emergency exit.

## Architecture & Design

### Storage Layout Strategy
We use the "Storage Gap" pattern to prevent collisions.
-   **Structure**: Each version (`TokenVaultV1`, `V2`, `V3`) defines the complete storage layout.
-   **Gap Management**:
    -   V1 reserves a 50-slot gap (`__gap`).
    -   V2 appends 4 new variables and reduces the gap to 42.
    -   V3 appends 2 new variables and reduces the gap to 40.
-   **Safety**: This ensures that new variables in upgrades land in previously reserved space, preventing overwrites of existing state.

### Access Control
We use `AccessControlUpgradeable` for RBAC.
-   **DEFAULT_ADMIN_ROLE**: Manages roles (initially the deployer).
-   **UPGRADER_ROLE**: Authorizes contract upgrades (`_authorizeUpgrade`).
-   **PAUSER_ROLE**: Can pause deposits in V2+.

### Security Features
-   **Initialization**: `initialize` function protected by `initializer`. Constructor disables initializers to protect implementation.
-   **Upgrades**: Restricted to `UPGRADER_ROLE`.
-   **Pausability**: V2 adds circuit breaker for deposits.
-   **Withdrawal Delay**: V3 adds mandatory delay for withdrawals to mitigate rapid drainage attacks.