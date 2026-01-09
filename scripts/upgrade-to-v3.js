const { ethers, upgrades } = require("hardhat");
const fs = require("fs");

async function main() {
  const [deployer] = await ethers.getSigners();
  console.log("Upgrading to V3 with account:", deployer.address);

  // Read proxy address (same as V1/V2)
  if (!fs.existsSync("deployed_v1.txt")) {
    throw new Error("V1 address not found. Run deploy-v1.js first.");
  }
  const proxyAddress = fs.readFileSync("deployed_v1.txt", "utf8").trim();
  console.log("Proxy Address:", proxyAddress);

  const TokenVaultV3 = await ethers.getContractFactory("TokenVaultV3");
  
  const tokenVaultV3 = await upgrades.upgradeProxy(proxyAddress, TokenVaultV3);
  await tokenVaultV3.waitForDeployment();
  
  console.log("Upgraded to TokenVaultV3");
  console.log("Implementation version:", await tokenVaultV3.getImplementationVersion());
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
