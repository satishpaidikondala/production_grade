const { ethers, upgrades } = require("hardhat");

async function main() {
  const [deployer] = await ethers.getSigners();
  console.log("Deploying contracts with the account:", deployer.address);

  // Deploy Mock Token first
  const MockERC20 = await ethers.getContractFactory("MockERC20");
  const mockToken = await MockERC20.deploy("Mock Token", "MTK");
  await mockToken.waitForDeployment();
  const mockTokenAddress = await mockToken.getAddress();
  console.log("MockToken deployed to:", mockTokenAddress);

  // Deploy V1
  const TokenVaultV1 = await ethers.getContractFactory("TokenVaultV1");
  const depositFee = 500; // 5%
  
  const tokenVault = await upgrades.deployProxy(TokenVaultV1, [mockTokenAddress, deployer.address, depositFee], {
    initializer: "initialize",
    kind: "uups",
  });
  await tokenVault.waitForDeployment();
  
  console.log("TokenVaultV1 deployed to:", await tokenVault.getAddress());
  
  // Save address for next scripts (in a real scenario, use a file or env)
  const fs = require("fs");
  fs.writeFileSync("deployed_v1.txt", await tokenVault.getAddress());
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
