// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import "@openzeppelin/contracts-upgradeable/access/AccessControlUpgradeable.sol";
import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

/**
 * @title TokenVaultV3
 * @dev V3 implementation. Adds withdrawal delays and emergency exit.
 */
contract TokenVaultV3 is Initializable, UUPSUpgradeable, AccessControlUpgradeable {
    using SafeERC20 for IERC20;

    bytes32 public constant UPGRADER_ROLE = keccak256("UPGRADER_ROLE");
    bytes32 public constant PAUSER_ROLE = keccak256("PAUSER_ROLE");

    // --- V1 Storage ---
    IERC20 public token;
    uint256 public depositFee;
    mapping(address => uint256) private _balances;
    uint256 public totalDeposits;

    // --- V2 Storage ---
    uint256 public yieldRate;
    mapping(address => uint256) public lastClaimTime;
    bool public paused;
    mapping(address => uint256) public userAccruedYield;

    // --- V3 Storage ---
    uint256 public withdrawalDelay; // Seconds
    struct WithdrawalRequest {
        uint256 amount;
        uint256 requestTime;
    }
    mapping(address => WithdrawalRequest) public withdrawalRequests;

    // Changes in V3: Added 2 variables (delay + requests mapping).
    // V2 gap was 42.
    // New used slots = 2.
    // Remaining gap = 42 - 2 = 40.
    uint256[40] private __gap;

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    // --- V1 Functions ---
    // (Should match V2's V1-copy exactly)
    function initialize(address _token, address _admin, uint256 _depositFee) external initializer {
        __AccessControl_init();
        __UUPSUpgradeable_init();

        token = IERC20(_token);
        depositFee = _depositFee;

        _grantRole(DEFAULT_ADMIN_ROLE, _admin);
        _grantRole(UPGRADER_ROLE, _admin);
    }

    function deposit(uint256 amount) external {
        require(!paused, "Deposits are paused");
        require(amount > 0, "Amount must be greater than 0");
        
        _updateYield(msg.sender);

        uint256 fee = (amount * depositFee) / 10000;
        uint256 netAmount = amount - fee;

        token.safeTransferFrom(msg.sender, address(this), amount);
        
        _balances[msg.sender] += netAmount;
        totalDeposits += netAmount;
    }

    // V3 Change: withdraw is replaced by request logic?
    // "TokenVaultV3.sol (must include all V1 + V2 functions plus)..."
    // Does `withdraw` still exist?
    // "requestWithdrawal(uint256 amount)" and "executeWithdrawal()".
    // If V3 enforces delay, `withdraw` (instant) should probably be disabled or revert?
    // Or `withdraw` is for "instant withdrawal if delay is 0"?
    // "V3 Withdrawal Delay: User must call requestWithdrawal(amount) first... After delay period, user can call executeWithdrawal()"
    // This implies the direct `withdraw` function should be removed or strictly controlled.
    // BUT "Must include all V1 + V2 functions".
    // If I remove `withdraw`, I break the interface (though technically V3 can change interface).
    // If I keep `withdraw`, does it bypass delay?
    // "V3 implements withdrawal delays".
    // I should probably make `withdraw` revert with "Use requestWithdrawal" OR alias it to request if delay is 0.
    // Safest bet: `withdraw` reverts to enforce the new flow.
    function withdraw(uint256 amount) external {
        revert("Use requestWithdrawal in V3");
    }

    function balanceOf(address user) external view returns (uint256) {
        return _balances[user];
    }

    function getDepositFee() external view returns (uint256) {
        return depositFee;
    }

    function getImplementationVersion() external pure returns (string memory) {
        return "V3";
    }

    function _authorizeUpgrade(address newImplementation) internal override onlyRole(UPGRADER_ROLE) {}

    // --- V2 Functions ---

    function setYieldRate(uint256 _yieldRate) external onlyRole(DEFAULT_ADMIN_ROLE) {
        _updateYield(msg.sender); 
        yieldRate = _yieldRate;
    }

    function getYieldRate() external view returns (uint256) {
        return yieldRate;
    }

    function claimYield() external returns (uint256) {
        _updateYield(msg.sender);
        uint256 payout = userAccruedYield[msg.sender];
        if (payout == 0) return 0;
        
        userAccruedYield[msg.sender] = 0;
        token.safeTransfer(msg.sender, payout);
        
        return payout;
    }

    function getUserYield(address user) external view returns (uint256) {
        uint256 pending = _calculatePendingYield(user);
        return userAccruedYield[user] + pending;
    }

    function pauseDeposits() external onlyRole(PAUSER_ROLE) {
        paused = true;
    }

    function unpauseDeposits() external onlyRole(PAUSER_ROLE) {
        paused = false;
    }

    function isDepositsPaused() external view returns (bool) {
        return paused;
    }

    function _updateYield(address user) internal {
        if (lastClaimTime[user] == 0) {
            lastClaimTime[user] = block.timestamp;
            return;
        }
        uint256 pending = _calculatePendingYield(user);
        if (pending > 0) {
            userAccruedYield[user] += pending;
        }
        lastClaimTime[user] = block.timestamp;
    }

    function _calculatePendingYield(address user) internal view returns (uint256) {
        if (lastClaimTime[user] == 0) return 0;
        uint256 timeElapsed = block.timestamp - lastClaimTime[user];
        if (timeElapsed == 0) return 0;
        return (_balances[user] * yieldRate * timeElapsed) / (365 days * 10000);
    }

    // --- V3 Functions ---

    function setWithdrawalDelay(uint256 _delaySeconds) external onlyRole(DEFAULT_ADMIN_ROLE) {
        withdrawalDelay = _delaySeconds;
    }

    function getWithdrawalDelay() external view returns (uint256) {
        return withdrawalDelay;
    }

    function requestWithdrawal(uint256 amount) external {
        require(amount > 0, "Amount must be > 0");
        require(_balances[msg.sender] >= amount, "Insufficient balance");
        
        // "New withdrawal request should cancel previous pending request"
        withdrawalRequests[msg.sender] = WithdrawalRequest({
            amount: amount,
            requestTime: block.timestamp
        });
    }

    function executeWithdrawal() external returns (uint256) {
        WithdrawalRequest memory req = withdrawalRequests[msg.sender];
        require(req.amount > 0, "No pending request");
        require(block.timestamp >= req.requestTime + withdrawalDelay, "Delay not met");
        require(_balances[msg.sender] >= req.amount, "Insufficient balance");

        delete withdrawalRequests[msg.sender];

        _updateYield(msg.sender);
        _balances[msg.sender] -= req.amount;
        totalDeposits -= req.amount;

        token.safeTransfer(msg.sender, req.amount);

        return req.amount;
    }

    function getWithdrawalRequest(address user) external view returns (uint256 amount, uint256 requestTime) {
        WithdrawalRequest memory req = withdrawalRequests[user];
        return (req.amount, req.requestTime);
    }

    function emergencyWithdraw() external returns (uint256) {
        // "Emergency withdrawal bypasses delay"
        // Usually implies draining entire balance.
        uint256 amount = _balances[msg.sender];
        require(amount > 0, "No balance");

        _updateYield(msg.sender);
        _balances[msg.sender] = 0;
        totalDeposits -= amount;
        
        // Clear pending request if any
        delete withdrawalRequests[msg.sender];

        token.safeTransfer(msg.sender, amount);
        return amount;
    }
}
