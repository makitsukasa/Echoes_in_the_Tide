// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "./BottleV2.sol";
import "@openzeppelin/contracts/utils/Base64.sol";

/// @notice A self-contained Ocean whose current owner lists and claim history
/// can be read from Polygon without an event index or a project-operated server.
/// Version 3 adds explicitly generated bottles, not an upgrade or migration.
contract OceanV3 {
    error OwnBottle();
    error NotDrifting();
    error EmptyURI();
    error InvalidPageSize();

    error RealBottleAvailable();
    error InvalidSeed();
    uint256 public constant version = 3;
    uint256 public constant GENERATED_VARIANTS = 512;
    uint256 public constant MAX_PAGE_SIZE = 50;

    BottleV2 public immutable bottle;
    mapping(uint256 tokenId => address creator) public creatorOf;
    mapping(uint256 tokenId => uint256 timestamp) public claimedAt;
    mapping(address creator => uint256 count) public driftingByCreator;

    event BottleMinted(address indexed sender, uint256 indexed tokenId, string tokenURI);
    event BottleClaimed(address indexed claimer, uint256 indexed tokenId);

    struct BottleInfo {
        uint256 tokenId;
        address creator;
        uint256 claimedAt;
        string tokenURI;
    }

    constructor() {
        bottle = new BottleV2(address(this));
    }

    /// @notice Initial ownership is the Ocean, not the message author.
    /// @dev Nonpayable. The user pays network gas, not a contract fee.
    function mintAndAssign(string calldata tokenURI) external {
        if (bytes(tokenURI).length == 0) revert EmptyURI();
        uint256 tokenId = bottle.mintToOcean(tokenURI);
        creatorOf[tokenId] = msg.sender;
        ++driftingByCreator[msg.sender];
        emit BottleMinted(msg.sender, tokenId, tokenURI);
    }

    function claim(uint256 tokenId) external {
        if (bottle.ownerOf(tokenId) != address(this) || claimedAt[tokenId] != 0) revert NotDrifting();
        address creator = creatorOf[tokenId];
        if (creator == msg.sender) revert OwnBottle();

        // Effects before the ERC721 receiver callback, so there cannot be a
        // second claim even when the recipient is a contract.
        claimedAt[tokenId] = block.timestamp;
        --driftingByCreator[creator];
        bottle.transferFromOcean(tokenId, msg.sender);
        emit BottleClaimed(msg.sender, tokenId);
    }

    /// @notice Locally composable, deterministic text. No AI service, oracle or operator.
    function generatedMessage(uint256 seed) public pure returns (string memory) {
        if (seed >= GENERATED_VARIANTS) revert InvalidSeed();
        string[8] memory opening = [unicode"遠くの灯りが、波の間で揺れています。", unicode"潮が引いた砂浜に、小さな模様が残りました。", unicode"曇った空の向こうにも、光はあります。", unicode"水面に映る月が、ゆっくり形を変えています。", unicode"貝殻の内側には、淡い色が隠れています。", unicode"夕暮れの海は、きょうの色を少しずつ手放します。", unicode"風が止むと、波の音がよく聞こえます。", unicode"岬の先で、空と海がひと続きに見えます。"];
        string[8] memory reflection = [unicode"答えが出ないことも、しばらくそのままで。", unicode"見慣れたものにも、まだ知らない面があります。", unicode"立ち止まる時間も、旅の一部です。", unicode"今日できなかったことは、明日への余白かもしれません。", unicode"小さな変化は、すぐには見えないものです。", unicode"急がずに、近くの景色を見てみましょう。", unicode"遠回りにも、そこでしか出会えない景色があります。", unicode"静かな時間に、思いがけない発見があるかもしれません。"];
        string[8] memory ending = [unicode"次の波まで、ひと息ついて。", unicode"穏やかなひとときがありますように。", unicode"この小瓶が、小さな休憩になりますように。", unicode"今日の空を、少しだけ覚えておいてください。", unicode"あなたの歩幅で進めますように。", unicode"またいつか、海を眺めたくなる日がありますように。", unicode"明日の景色が、少し違って見えますように。", unicode"よい一日を。"];
        return string.concat(opening[seed & 7], reflection[(seed >> 3) & 7], ending[(seed >> 6) & 7]);
    }

    function generatedURI(uint256 seed) public pure returns (string memory) {
        return string.concat("data:application/json;base64,", Base64.encode(bytes(string.concat(
            '{"name":"Echoes in the Tide (generated)","description":"', generatedMessage(seed), '","image":""}'
        ))));
    }

    /// @notice A generated bottle is created only upon actual pickup, paid by
    /// the collector, and only when no human-authored bottle is eligible.
    /// Zero creator marks generated origin; it can never be issued by mintAndAssign.
    function claimGenerated(uint256 seed) external {
        if (bottle.balanceOf(address(this)) != driftingByCreator[msg.sender]) revert RealBottleAvailable();
        string memory uri = generatedURI(seed);
        uint256 tokenId = bottle.mintToOcean(uri);
        claimedAt[tokenId] = block.timestamp;
        emit BottleMinted(address(0), tokenId, uri);
        bottle.transferFromOcean(tokenId, msg.sender);
        emit BottleClaimed(msg.sender, tokenId);
    }

    /// @notice Count the exact number of drifting bottles another viewer may pick.
    function eligibleDriftingCount(address viewer) external view returns (uint256) {
        return bottle.balanceOf(address(this)) - driftingByCreator[viewer];
    }

    /// @notice Owner enumeration is bounded and does not scan the global token IDs.
    /// @dev Pin multiple pages to the same block if taking a consistent snapshot.
    /// The enumeration order can change after transfers (ERC721Enumerable).
    function ownedPage(address owner, uint256 cursor, uint256 limit)
        external
        view
        returns (BottleInfo[] memory items, uint256 total, uint256 nextCursor)
    {
        if (limit == 0 || limit > MAX_PAGE_SIZE) revert InvalidPageSize();
        total = bottle.balanceOf(owner);
        if (cursor >= total) return (new BottleInfo[](0), total, total);
        uint256 remaining = total - cursor;
        uint256 size = remaining < limit ? remaining : limit;
        items = new BottleInfo[](size);
        for (uint256 i; i < size; ++i) {
            items[i] = _info(bottle.tokenOfOwnerByIndex(owner, cursor + i));
        }
        return (items, total, cursor + size);
    }

    /// @notice Read a small set of randomly chosen owner indices with one RPC call.
    /// @dev Caller may use this to draw an unbiased subset without a global scan.
    /// The frontend must choose distinct indices and use one consistent block.
    function ownedAtIndices(address owner, uint256[] calldata indices)
        external
        view
        returns (BottleInfo[] memory items)
    {
        if (indices.length == 0 || indices.length > MAX_PAGE_SIZE) revert InvalidPageSize();
        items = new BottleInfo[](indices.length);
        for (uint256 i; i < indices.length; ++i) {
            items[i] = _info(bottle.tokenOfOwnerByIndex(owner, indices[i]));
        }
    }

    function _info(uint256 tokenId) private view returns (BottleInfo memory) {
        return BottleInfo(tokenId, creatorOf[tokenId], claimedAt[tokenId], bottle.tokenURI(tokenId));
    }
}
