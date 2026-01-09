const { ethers, upgrades } = require("hardhat");
const fs = require("fs");

async function main() {
  const [deployer] = await ethers.getSigners();
  console.log("Upgrading to V2 with account:", deployer.address);

  // Read V1 address
  if (!fs.existsSync("deployed_v1.txt")) {
    throw new Error("V1 address not found. Run deploy-v1.js first.");
  }
  const proxyAddress = fs.readFileSync("deployed_v1.txt", "utf8").trim();
  console.log("Proxy Address:", proxyAddress);

  const TokenVaultV2 = await ethers.getContractFactory("TokenVaultV2");
  
  const tokenVaultV2 = await upgrades.upgradeProxy(proxyAddress, TokenVaultV2);
  await tokenVaultV2.waitForDeployment();
  
  console.log("Upgraded to TokenVaultV2");
  console.log("Implementation version:", await tokenVaultV2.getImplementationVersion());
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
